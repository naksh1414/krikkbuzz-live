import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { appendBall, ballsSince, ballEvents } = await import('../src/matches/ballStore.js');

const app = buildApp();
const nb = (runsBat = 0) => ({ cycle: 0, innings: 1 as const, over: 0, ballInOver: 0, legal: true, runsBat, extras: 0, extraType: null, wicket: false, batter: 'a', bowler: 'b' });

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

describe('ballStore', () => {
  it('concurrent appends get seqs 1,2,3', async () => {
    const r = await Promise.all([1, 2, 3].map((i) => appendBall('demo', nb(i))));
    expect(r.map((x) => x.seq).sort()).toEqual([1, 2, 3]);
  });
  it('since filters, ordered; past end empty', async () => {
    for (let i = 0; i < 3; i++) await appendBall('demo', nb(i));
    expect((await ballsSince('demo', 1)).map((x) => x.seq)).toEqual([2, 3]);
    expect(await ballsSince('demo', 99)).toEqual([]);
  });
  it('emits ball after commit', async () => {
    const got = new Promise<any>((res) => ballEvents.once('ball', async (b) => res({ b, seen: await ballsSince('demo', 0) })));
    await appendBall('demo', nb());
    const { b, seen } = await got;
    expect(seen.map((x: any) => x.seq)).toEqual([b.seq]);
  });
});

describe('routes', () => {
  it('lists matches with score', async () => {
    await appendBall('demo', nb(4));
    const r = await request(app).get('/api/matches');
    expect(r.body.matches[0]).toMatchObject({ id: 'demo', status: 'live', score: { runs: 4, legalBalls: 1 } });
  });
  it('balls since', async () => {
    for (let i = 0; i < 3; i++) await appendBall('demo', nb());
    const r = await request(app).get('/api/matches/demo/balls?since=1');
    expect(r.body.balls.map((x: any) => x.seq)).toEqual([2, 3]);
    expect((await request(app).get('/api/matches/demo/balls')).body.balls).toHaveLength(3);
  });
  it('unknown 404', async () => {
    expect((await request(app).get('/api/matches/nope/balls')).status).toBe(404);
  });
});

describe('emit isolation', () => {
  it('throwing listener does not reject a committed append', async () => {
    const bad = () => { throw new Error('boom'); };
    ballEvents.on('ball', bad);
    try {
      const b = await appendBall('demo', nb());
      expect(b.seq).toBe(1);
      expect(await ballsSince('demo', 0)).toHaveLength(1);
    } finally { ballEvents.off('ball', bad); }
  });
});
