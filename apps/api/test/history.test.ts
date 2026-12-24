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
const { scorecard } = await import('../src/matches/scorecard.js');

const IDS = ['ind-aus-1', 'eng-sa-2', 'pak-nz-3', 'ind-sl-4', 'aus-eng-5'];
const app = buildApp({ llm: { complete: async () => 'ok' }, authLimiter: { allow: () => true } });
let token = '';

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
  token = (await request(app).post('/api/auth/signup').send({ email: 'a@b.com', name: 'A', password: 'password1' })).body.token;
});
afterAll(() => pool.end());

describe('completed matches', () => {
  it('seeds 5, idempotent', async () => {
    await migrate();
    const r = await pool.query("SELECT id FROM matches WHERE status='completed' ORDER BY id");
    expect(r.rows.map((x) => x.id)).toEqual([...IDS].sort());
    expect((await pool.query('SELECT COUNT(*)::int n FROM balls WHERE match_id=$1', [IDS[0]])).rows[0].n).toBeGreaterThan(100);
  });
  it('every seeded innings has a grounded template summary, idempotent', async () => {
    await migrate();
    const r = await request(app).get(`/api/matches/${IDS[0]}/summaries`);
    expect(r.body.summaries).toHaveLength(2);
    const b = await ballsSince(IDS[0]!, 0);
    const i1 = scorecard(b.filter((x) => x.innings === 1));
    const s1 = r.body.summaries.find((x: any) => x.innings === 1);
    expect(s1.highlights).toHaveLength(3);
    expect(s1.highlights[0]).toContain(`${i1.runs}/${i1.wickets} in ${i1.overs} overs`);
    for (const id of IDS) expect((await pool.query('SELECT COUNT(*)::int n FROM summaries WHERE match_id=$1', [id])).rows[0].n).toBe(2);
  });
  it('result matches the balls', async () => {
    for (const id of IDS) {
      const { rows: [m] } = await pool.query('SELECT result, started_at FROM matches WHERE id=$1', [id]);
      const b = await ballsSince(id, 0);
      expect(b.map((x) => x.seq)).toEqual(b.map((_, i) => i + 1));
      const sc = (n: number) => scorecard(b.filter((x) => x.innings === n));
      const [i1, i2] = [sc(1), sc(2)];
      expect(i1.legalBalls).toBeLessThanOrEqual(120);
      expect(i2.runs <= i1.runs || i2.wickets < 10).toBe(true);
      if (i2.runs > i1.runs) expect(m.result).toMatch(new RegExp(`won by ${10 - i2.wickets} wickets \\(${120 - i2.legalBalls} balls left\\)$`));
      else if (i2.runs < i1.runs) expect(m.result).toMatch(new RegExp(`won by ${i1.runs - i2.runs} runs$`));
      else expect(m.result).toMatch(/tied/);
      expect(m.started_at).toBeTruthy();
    }
  });
  it('list: live first, then newest; innings summary', async () => {
    const { matches } = (await request(app).get('/api/matches')).body;
    expect(matches[0]).toMatchObject({ id: 'demo', status: 'live', result: null });
    const done = matches.filter((m: any) => m.status !== 'live');
    expect(done).toHaveLength(5);
    const t = done.map((m: any) => Date.parse(m.startedAt));
    expect(t).toEqual([...t].sort((a, b) => b - a));
    const m = done[0];
    expect(m.score.runs).toBe(m.innings[1].runs);
    expect(m.innings).toHaveLength(2);
    expect(m.innings[0]).toEqual({ innings: 1, runs: expect.any(Number), wickets: expect.any(Number), overs: expect.any(String) });
  });
  it('423 on predict and chat', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const p = await request(app).post(`/api/matches/${IDS[0]}/predictions`).set(auth).send({ innings: 1, over: 0, bucket: '0-5' });
    expect([p.status, p.body]).toEqual([423, { error: 'match has ended' }]);
    const c = await request(app).post(`/api/matches/${IDS[0]}/chat`).set(auth).send({ text: 'hi' });
    expect([c.status, c.body]).toEqual([423, { error: 'match has ended' }]);
  });
  it('ask works and replay works', async () => {
    const a = await request(app).post(`/api/matches/${IDS[0]}/ask`).set({ Authorization: `Bearer ${token}` }).send({ question: 'who top scored?' });
    expect(a.status).toBe(200);
    const n = (await ballsSince(IDS[0]!, 0)).length;
    const r = await request(app).get(`/api/matches/${IDS[0]}/balls?since=${n - 2}`);
    expect(r.body.balls.map((x: any) => x.seq)).toEqual([n - 1, n]);
  });
});
