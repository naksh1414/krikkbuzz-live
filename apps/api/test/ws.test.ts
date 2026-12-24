import { beforeAll, beforeEach, afterAll, afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { appendBall, ballsSince } = await import('../src/matches/ballStore.js');
const { attachWs } = await import('../src/realtime/wsServer.js');

const nb = (runsBat = 0) => ({ cycle: 0, innings: 1 as const, over: 0, ballInOver: 1, legal: true, runsBat, extras: 0, extraType: null, wicket: false, batter: 'a', bowler: 'b' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let server: http.Server;
let port: number;
const open: WebSocket[] = [];

async function start(opts?: Parameters<typeof attachWs>[1]) {
  server = http.createServer();
  attachWs(server, opts);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as AddressInfo).port;
}
function client(q: string) {
  const ws = new WebSocket(`ws://localhost:${port}/ws?${q}`);
  const msgs: any[] = [];
  ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
  open.push(ws);
  return { ws, msgs, opened: new Promise<void>((r) => ws.on('open', () => r())) };
}
const waitFor = async (f: () => boolean, ms = 2000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(5); };

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterEach(async () => {
  open.splice(0).forEach((w) => w.terminate());
  await new Promise((r) => server.close(r));
});
afterAll(() => pool.end());

describe('ws replay', () => {
  it('ball payload carries nonStriker', async () => {
    await start();
    const c = client('matchId=demo&since=0');
    await c.opened;
    await appendBall('demo', { ...nb(), nonStriker: 'c' });
    await waitFor(() => c.msgs.length === 1);
    expect(c.msgs[0]).toMatchObject({ type: 'ball', batter: 'a', nonStriker: 'c' });
  });
  it('replays 1..5 then live 6 in order', async () => {
    for (let i = 0; i < 5; i++) await appendBall('demo', nb());
    await start();
    const c = client('matchId=demo&since=0');
    await waitFor(() => c.msgs.length === 5);
    await appendBall('demo', nb());
    await waitFor(() => c.msgs.length === 6);
    expect(c.msgs.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(c.msgs.every((m) => m.type === 'ball')).toBe(true);
  });

  it('ball inserted while replay query pending: no gap, no duplicate', async () => {
    await appendBall('demo', nb());
    await appendBall('demo', nb());
    await start({
      ballsSince: async (m, s) => { const r = await ballsSince(m, s); await sleep(150); return r; }, // snapshot taken, then delay
    });
    const c = client('matchId=demo&since=0');
    await c.opened;
    await sleep(40);
    await appendBall('demo', nb()); // lands while replay is stalled
    await waitFor(() => c.msgs.length >= 3);
    await sleep(250);
    expect(c.msgs.map((m) => m.seq)).toEqual([1, 2, 3]);
  });

  it('duplicate case: insert before the delayed query runs', async () => {
    await appendBall('demo', nb());
    await start({
      ballsSince: async (m, s) => { await sleep(100); return ballsSince(m, s); }, // snapshot after insert
    });
    const c = client('matchId=demo&since=0');
    await c.opened;
    await sleep(30);
    await appendBall('demo', nb());
    await sleep(300);
    expect(c.msgs.map((m) => m.seq)).toEqual([1, 2]);
  });

  it('since beyond max: silence, then next ball arrives; reconnect gets only newer', async () => {
    for (let i = 0; i < 3; i++) await appendBall('demo', nb());
    await start();
    const c = client('matchId=demo&since=99');
    await c.opened;
    await sleep(100);
    expect(c.msgs).toEqual([]);
    await appendBall('demo', nb());
    await waitFor(() => c.msgs.length === 1);
    expect(c.msgs[0].seq).toBe(4);
    const d = client('matchId=demo&since=4');
    await d.opened;
    await appendBall('demo', nb());
    await waitFor(() => d.msgs.length === 1);
    expect(d.msgs.map((m) => m.seq)).toEqual([5]);
  });

  it('50 clients all get a ball within 1000ms', async () => {
    await start();
    const cs = Array.from({ length: 50 }, () => client('matchId=demo&since=0'));
    await Promise.all(cs.map((c) => c.opened));
    await sleep(100);
    const t = Date.now();
    await appendBall('demo', nb());
    await waitFor(() => cs.every((c) => c.msgs.length === 1), 1000);
    expect(cs.every((c) => c.msgs.length === 1)).toBe(true);
    expect(Date.now() - t).toBeLessThan(1000);
  });

  const refused = (ws: WebSocket) => new Promise<number>((r) => { ws.on('unexpected-response', (_q, res) => r(res.statusCode ?? 0)); ws.on('error', () => {}); });

  it('missing matchId is refused', async () => {
    await start();
    expect(await refused(client('since=0').ws)).toBe(400);
  });

  it('unknown matchId is refused', async () => {
    await start();
    expect(await refused(client('matchId=nope&since=0').ws)).toBe(404);
  });

  it('foreign Origin is refused, same-host and absent Origin connect', async () => {
    await start();
    const url = `ws://localhost:${port}/ws?matchId=demo`;
    const evil = new WebSocket(url, { headers: { origin: 'https://evil.example' } });
    open.push(evil);
    expect(await refused(evil)).toBe(403);
    const same = new WebSocket(url, { headers: { origin: `http://localhost:${port}` } });
    open.push(same);
    await new Promise((r) => same.on('open', r));
    await client('matchId=demo').opened;
  });

  it('proxied handshakes pass: forwarded host matches, loopback origin allowed outside production', async () => {
    await start();
    const url = `ws://localhost:${port}/ws?matchId=demo`;
    const fwd = new WebSocket(url, { headers: { origin: 'https://app.example.com', 'x-forwarded-host': 'app.example.com' } });
    open.push(fwd);
    await new Promise((r) => fwd.on('open', r));
    const dev = new WebSocket(url, { headers: { origin: 'http://localhost:3000' } });
    open.push(dev);
    await new Promise((r) => dev.on('open', r));
  });

  it('Origin listed in WS_ALLOWED_ORIGINS connects', async () => {
    process.env.WS_ALLOWED_ORIGINS = 'https://app.example, https://b.example';
    try {
      await start();
      const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo`, { headers: { origin: 'https://app.example' } });
      open.push(ws);
      await new Promise((r) => ws.on('open', r));
    } finally { delete process.env.WS_ALLOWED_ORIGINS; }
  });

  it('rooms are per match', async () => {
    await pool.query("INSERT INTO matches (id, title, status) VALUES ('other', 'Other', 'live')");
    await start();
    const c = client('matchId=other&since=0');
    await c.opened;
    await appendBall('demo', nb());
    await sleep(100);
    expect(c.msgs).toEqual([]);
  });

  it('caps connections per IP; a closed one frees its slot', async () => {
    await start({ maxPerIp: 2 });
    const a = client('matchId=demo'); await a.opened;
    await client('matchId=demo').opened;
    expect(await refused(client('matchId=demo').ws)).toBe(429);
    a.ws.close();
    await sleep(100);
    await client('matchId=demo').opened;
  });

  const closed = (ws: WebSocket) => new Promise<number>((r) => ws.on('close', (code) => r(code)));

  it('frames over 4 KB close the socket (1009)', async () => {
    await start();
    const c = client('matchId=demo'); await c.opened;
    const done = closed(c.ws);
    c.ws.send('x'.repeat(5000));
    expect(await done).toBe(1009);
  });

  it('more than 20 client messages in 10 s close with 1008', async () => {
    await start();
    const c = client('matchId=demo'); await c.opened;
    const done = closed(c.ws);
    for (let i = 0; i < 20; i++) c.ws.send('hi');
    await sleep(100);
    expect(c.ws.readyState).toBe(WebSocket.OPEN);
    c.ws.send('hi');
    expect(await done).toBe(1008);
  });
});
