import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { appendBall, ballsSince } = await import('../src/matches/ballStore.js');
const { startCommentary, templateCommentary } = await import('../src/ai/commentary.js');

const nb = (o: Record<string, unknown> = {}) => ({ cycle: 0, innings: 1 as const, over: 0, ballInOver: 1, legal: true, runsBat: 4, extras: 0, extraType: null, wicket: false, batter: 'Rohit', bowler: 'Babar', ...o });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (f: () => boolean, ms = 2000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(5); };

const sent: any[] = [];
const out = { broadcast: (m: string, msg: any) => sent.push([m, msg]) };
let stop = () => {};

beforeAll(migrate);
beforeEach(async () => {
  sent.length = 0;
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterEach(() => stop());
afterAll(() => pool.end());
import { afterEach } from 'vitest';

describe('commentary', () => {
  it('hung llm never delays the append; template arrives after timeout', async () => {
    stop = startCommentary({ complete: () => new Promise(() => {}) }, out, 60);
    const t = Date.now();
    const b = await appendBall('demo', nb());
    expect(Date.now() - t).toBeLessThan(500);
    expect(b.seq).toBe(1);
    expect(sent).toHaveLength(0);
    await waitFor(() => sent.length === 1);
    expect(sent[0][1]).toEqual({ type: 'commentary', seq: 1, text: templateCommentary(b) });
    expect((await ballsSince('demo', 0))[0]!.commentary).toBe(templateCommentary(b));
  });
  it('invented number falls back to template', async () => {
    stop = startCommentary({ complete: async () => 'Rohit smashes it for 99 runs' }, out);
    const b = await appendBall('demo', nb());
    await waitFor(() => sent.length === 1);
    expect(sent[0][1].text).toBe(templateCommentary(b));
  });
  it('good text stored and broadcast with same seq', async () => {
    stop = startCommentary({ complete: async () => 'Rohit finds the rope, 4 runs off Babar' }, out);
    await appendBall('demo', nb());
    const b2 = await appendBall('demo', nb());
    await waitFor(() => sent.length === 2);
    const s2 = sent.find((x) => x[1].seq === b2.seq);
    expect(s2[1]).toEqual({ type: 'commentary', seq: 2, text: 'Rohit finds the rope, 4 runs off Babar' });
    expect((await ballsSince('demo', 0))[1]!.commentary).toBe('Rohit finds the rope, 4 runs off Babar');
  });
  it('llm error falls back; prompt carries only the ball row', async () => {
    let user = '';
    stop = startCommentary({ complete: async (o) => { user = o.user; throw new Error('x'); } }, out);
    await appendBall('demo', nb({ wicket: true, runsBat: 0 }));
    await waitFor(() => sent.length === 1);
    expect(sent[0][1].text).toContain('WICKET');
    expect(JSON.parse(user)).toMatchObject({ batter: 'Rohit', wicket: true });
  });
  it('prompt gives 1-based over and ball, asks for at most 12 words', async () => {
    let seen = { system: '', user: '' };
    stop = startCommentary({ complete: async (o) => { seen = o; return 'Rohit goes for 8 on the eighth over'; } }, out);
    await appendBall('demo', nb({ over: 7, ballInOver: 3 }));
    await waitFor(() => sent.length === 1);
    expect(JSON.parse(seen.user)).toMatchObject({ over: 8, ballInOver: 3 });
    expect(seen.system).toMatch(/at most 12 words/);
    expect(seen.system).toMatch(/1-based/i);
  });
});
