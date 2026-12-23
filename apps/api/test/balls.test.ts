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

describe('non-striker', () => {
  it('stored and returned over REST', async () => {
    await appendBall('demo', { ...nb(), nonStriker: 'c' });
    const r = await request(app).get('/api/matches/demo/balls?since=0');
    expect(r.body.balls[0]).toMatchObject({ batter: 'a', nonStriker: 'c' });
  });
  it('seeded balls are all backfilled; backfill is idempotent', async () => {
    const q = "SELECT COUNT(*)::int n FROM balls WHERE non_striker IS NULL AND match_id <> 'demo'";
    expect((await pool.query(q)).rows[0].n).toBe(0);
    await pool.query("UPDATE balls SET non_striker=NULL WHERE match_id='ind-aus-1'");
    const before = (await pool.query("SELECT seq, non_striker FROM balls WHERE match_id='pak-nz-3' ORDER BY seq")).rows;
    await migrate();
    expect((await pool.query(q)).rows[0].n).toBe(0);
    const rows = (await ballsSince('ind-aus-1', 0));
    expect(rows.every((b) => b.nonStriker && b.nonStriker !== b.batter)).toBe(true);
    await migrate();
    expect((await pool.query("SELECT seq, non_striker FROM balls WHERE match_id='pak-nz-3' ORDER BY seq")).rows).toEqual(before);
  });
  it('legacy demo balls get a non-striker too', async () => {
    await pool.query("INSERT INTO balls (match_id,seq,cycle,innings,over,ball_in_over,legal,runs_bat,batter,bowler) VALUES ('demo',1,0,1,0,1,true,0,'Rohit','x'),('demo',2,0,1,0,2,true,0,'Rohit','x')");
    await migrate();
    expect((await ballsSince('demo', 0)).map((b) => b.nonStriker)).toEqual(['Gill', 'Gill']);
  });
});
