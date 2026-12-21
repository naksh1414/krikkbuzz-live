import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { ballsSince } = await import('../src/matches/ballStore.js');
const { nextDelivery, advance, initialState } = await import('../src/sim/outcomes.js');
const { startSimulator } = await import('../src/sim/simulator.js');
const { createSeededRng } = await import('../src/sim/rng.js');

const app = buildApp({ authLimiter: { allow: () => true } });
beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

function play(n: number, seed = 1) {
  const rng = createSeededRng(seed);
  let s = initialState(0, 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const b = nextDelivery(s, rng);
    out.push({ ...b, seq: i + 1, matchId: 'demo', commentary: null });
    s = advance(s, b);
  }
  return { out, s };
}

describe('outcomes', () => {
  it('completed overs have exactly 6 legal balls', () => {
    const { out } = play(400);
    const by = new Map<string, number>();
    for (const b of out) if (b.legal) by.set(`${b.cycle}.${b.innings}.${b.over}`, (by.get(`${b.cycle}.${b.innings}.${b.over}`) ?? 0) + 1);
    const full = [...by.values()].slice(0, -1);
    expect(full.length).toBeGreaterThan(10);
    expect(full.every((n) => n === 6)).toBe(true);
  });
  it('wide and noball are not legal and do not advance ballInOver', () => {
    const { out } = play(600, 7);
    const ex = out.filter((b) => b.extraType === 'wide' || b.extraType === 'noball');
    expect(ex.length).toBeGreaterThan(0);
    for (const b of ex) { expect(b.legal).toBe(false); expect(b.extras).toBe(1); }
    const i = out.findIndex((b, k) => k > 0 && !b.legal && out[k - 1]!.over === b.over);
    expect(out[i]!.ballInOver).toBe(out[i - 1]!.ballInOver);
  });
  it('innings 1 then 2 then cycle+1 with seq continuing', () => {
    const { out } = play(1000, 3);
    expect(out.some((b) => b.cycle === 0 && b.innings === 2)).toBe(true);
    expect(out.some((b) => b.cycle === 1 && b.innings === 1)).toBe(true);
    expect(out.map((b) => b.seq)).toEqual(out.map((_, i) => i + 1));
  });
  it('innings ends at 20 overs when no wickets', () => {
    let s = initialState(0, 1);
    const rng = () => 0.5; // one run each ball
    let legal = 0;
    while (s.innings === 1) { const b = nextDelivery(s, rng); if (b.legal) legal++; s = advance(s, b); }
    expect(legal).toBe(120);
  });
  it('innings ends at 10 wickets', () => {
    let s = initialState(0, 1);
    const rng = () => 0.99; // wicket band
    let n = 0;
    while (s.innings === 1) { s = advance(s, nextDelivery(s, rng)); n++; }
    expect(n).toBe(10);
  });
});

describe('simulate endpoint', () => {
  async function tokens() {
    const admin = (await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'adminpass1' })).body.token;
    const fan = (await request(app).post('/api/auth/signup').send({ email: 'f@x.com', name: 'F', password: 'password1' })).body.token;
    return { admin, fan };
  }
  const sim = (t: string | null, body: object, id = 'demo') => {
    const r = request(app).post(`/api/matches/${id}/simulate`);
    return (t ? r.set('Authorization', `Bearer ${t}`) : r).send(body);
  };
  it('401/403/200', async () => {
    const { admin, fan } = await tokens();
    expect((await sim(null, {})).status).toBe(401);
    expect((await sim(fan, {})).status).toBe(403);
    const r = await sim(admin, { balls: 8 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ inserted: 8, lastSeq: 8 });
    expect((await sim(admin, {})).body).toEqual({ inserted: 6, lastSeq: 14 });
  });
  it('rejects bad count and unknown match', async () => {
    const { admin } = await tokens();
    expect((await sim(admin, { balls: 121 })).status).toBe(400);
    expect((await sim(admin, {}, 'nope')).status).toBe(404);
  });
  it('resumes state from DB (over continues across calls)', async () => {
    const { admin } = await tokens();
    await sim(admin, { balls: 3 });
    await sim(admin, { balls: 60 });
    const legal = (await ballsSince('demo', 0)).filter((b) => b.over === 0 && b.legal).length;
    expect(legal).toBe(6);
  });
});

describe('ticker', () => {
  it('inserts >=5 balls in 150ms at tickMs 10', async () => {
    const s = startSimulator('demo', 10);
    await new Promise((r) => setTimeout(r, 150));
    s.stop(); await new Promise((r) => setTimeout(r, 50));
    expect((await ballsSince('demo', 0)).length).toBeGreaterThanOrEqual(5);
  });
});
