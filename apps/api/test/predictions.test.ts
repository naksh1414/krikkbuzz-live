import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { appendBall } = await import('../src/matches/ballStore.js');
const { settleOver, startPredictions } = await import('../src/predictions/service.js');

const app = buildApp({ authLimiter: { allow: () => true } });
const nb = (o: Record<string, unknown> = {}) => ({ cycle: 0, innings: 1 as const, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'a', bowler: 'b', ...o });
const bowlOver = async (over: number, runsEach: number, extra?: object) => {
  if (extra) await appendBall('demo', nb({ over, ...extra }));
  for (let i = 1; i <= 6; i++) await appendBall('demo', nb({ over, ballInOver: i, runsBat: runsEach }));
};
let n = 0;
async function user() {
  const r = await request(app).post('/api/auth/signup').send({ email: `u${++n}@x.com`, name: `U${n}`, password: 'password1' });
  return r.body.token as string;
}
const predict = (t: string | null, body: object, id = 'demo') => {
  const r = request(app).post(`/api/matches/${id}/predictions`);
  return (t ? r.set('Authorization', `Bearer ${t}`) : r).send(body);
};

beforeAll(migrate);
beforeEach(async () => {
  n = 0;
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

describe('predictions', () => {
  it('401, 400, 404', async () => {
    const t = await user();
    expect((await predict(null, { innings: 1, over: 0, bucket: '0-5' })).status).toBe(401);
    expect((await predict(t, { innings: 1, over: 0, bucket: '5-9' })).status).toBe(400);
    expect((await predict(t, { innings: 3, over: 0, bucket: '0-5' })).status).toBe(400);
    expect((await predict(t, { innings: 1, over: 0, bucket: '0-5' }, 'nope')).status).toBe(404);
  });
  it('201 then duplicate 409', async () => {
    const t = await user();
    const r = await predict(t, { innings: 1, over: 0, bucket: '0-5' });
    expect(r.status).toBe(201);
    expect(r.body.prediction).toMatchObject({ innings: 1, over: 0, bucket: '0-5' });
    expect((await predict(t, { innings: 1, over: 0, bucket: '6-10' })).status).toBe(409);
  });
  it('423 once the over has a ball, and for past overs', async () => {
    const t = await user();
    await appendBall('demo', nb({ over: 1 }));
    expect((await predict(t, { innings: 1, over: 1, bucket: '0-5' })).status).toBe(423);
    expect((await predict(t, { innings: 1, over: 0, bucket: '0-5' })).status).toBe(423);
    expect((await predict(t, { innings: 1, over: 2, bucket: '0-5' })).status).toBe(201);
  });
  it('race: prediction waiting behind an in-flight first ball is rejected', async () => {
    const t = await user();
    const c = await pool.connect();
    await c.query('BEGIN');
    await c.query("SELECT 1 FROM matches WHERE id='demo' FOR UPDATE"); // append in flight
    const pending = predict(t, { innings: 1, over: 0, bucket: '0-5' }).then((r) => r.status);
    await new Promise((r) => setTimeout(r, 100));
    await c.query(`INSERT INTO balls (match_id,seq,cycle,innings,over,ball_in_over,legal,runs_bat,extras,batter,bowler)
                   VALUES ('demo',1,0,1,0,1,true,0,0,'a','b')`);
    await c.query('COMMIT');
    c.release();
    expect(await pending).toBe(423);
    expect((await pool.query('SELECT 1 FROM predictions')).rowCount).toBe(0);
  });
  it('settle awards 10 exact, 3 adjacent, 0 far; leaderboard sorted; extras count', async () => {
    const [a, b, c] = [await user(), await user(), await user()];
    await predict(a, { innings: 1, over: 0, bucket: '11+' }); // exact
    await predict(b, { innings: 1, over: 0, bucket: '6-10' }); // adjacent
    await predict(c, { innings: 1, over: 0, bucket: '0-5' }); // far
    // 6 legal runs + wide with 5 extras = 11 => 11+ (6-10 if extras were ignored)
    await bowlOver(0, 1, { legal: false, extras: 5, extraType: 'wide', runsBat: 0, ballInOver: 0 });
    await settleOver('demo', 0, 1, 0);
    const r = await request(app).get('/api/matches/demo/leaderboard');
    expect(r.body.leaderboard.map((x: any) => [x.name, x.points])).toEqual([['U1', 10], ['U2', 3], ['U3', 0]]);
    await settleOver('demo', 0, 1, 0); // idempotent
    expect((await request(app).get('/api/matches/demo/leaderboard')).body.leaderboard[0].points).toBe(10);
  });
  it('listener settles on 6th legal ball and broadcasts leaderboard', async () => {
    const t = await user();
    await predict(t, { innings: 1, over: 0, bucket: '0-5' });
    const sent: any[] = [];
    const stop = startPredictions({ broadcast: (m, msg) => sent.push([m, msg]) });
    try {
      await bowlOver(0, 0);
      await new Promise((r) => setTimeout(r, 150));
    } finally { stop(); }
    expect(sent).toHaveLength(1);
    expect(sent[0][1]).toMatchObject({ type: 'leaderboard', rows: [{ points: 10 }] });
  });
});
