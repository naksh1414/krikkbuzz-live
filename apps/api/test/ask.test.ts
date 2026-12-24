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
const { buildStats, REFUSAL, BUSY } = await import('../src/ai/ask.js');

let reply: () => Promise<string> = async () => '';
let seen: { system: string; user: string } = { system: '', user: '' };
const llm = { complete: async (o: any) => { seen = o; return reply(); } };
let app = buildApp({ llm, authLimiter: { allow: () => true } });

const nb = (o: Record<string, unknown> = {}) => ({ cycle: 0, innings: 1 as const, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'Rohit', bowler: 'Babar', ...o });
async function seed() {
  await appendBall('demo', nb({ runsBat: 4 }));
  await appendBall('demo', nb({ runsBat: 6, ballInOver: 2 }));
  await appendBall('demo', nb({ runsBat: 1, ballInOver: 3 }));
  await appendBall('demo', nb({ batter: 'Gill', runsBat: 2, ballInOver: 4 }));
  await appendBall('demo', nb({ batter: 'Gill', legal: false, extras: 1, extraType: 'wide', ballInOver: 4 }));
  await appendBall('demo', nb({ batter: 'Gill', wicket: true, ballInOver: 5 }));
}
let token = '';
const ask = (t: string | null, question: unknown, id = 'demo') => {
  const r = request(app).post(`/api/matches/${id}/ask`);
  return (t ? r.set('Authorization', `Bearer ${t}`) : r).send({ question });
};

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
  app = buildApp({ llm, authLimiter: { allow: () => true } });
  token = (await request(app).post('/api/auth/signup').send({ email: 'a@b.com', name: 'A', password: 'password1' })).body.token;
  reply = async () => '';
});
afterAll(() => pool.end());

describe('buildStats', () => {
  it('aggregates from stored balls', async () => {
    await seed();
    const s = await buildStats('demo');
    expect(s.score).toMatchObject({ runs: 14, wickets: 1, overs: '0.5' });
    expect(s.topScorer).toEqual({ name: 'Rohit', runs: 11 });
    expect(s.topWicketTaker).toEqual({ name: 'Babar', wickets: 1 });
    expect(s.batters.find((b) => b.name === 'Rohit')).toEqual({ name: 'Rohit', runs: 11, balls: 3, fours: 1, sixes: 1 });
    expect(s.extras).toBe(1);
    expect(s.scope).toMatch(/cycle 0.*both innings/);
    expect(s.wicketsFallen).toBe(1);
    expect(s).toMatchObject({ totalFours: 1, totalSixes: 1 });
    expect(s.inningsScores).toMatchObject([{ innings: 1, runs: 14, wickets: 1, overs: '0.5', runRate: 16.8 }]);
  });
  it('keeps top 3 batters only', async () => {
    for (const [i, n] of ['A', 'B', 'C', 'D'].entries()) await appendBall('demo', nb({ batter: n, runsBat: 6 - i, ballInOver: i + 1 }));
    expect((await buildStats('demo')).batters.map((b) => b.name)).toEqual(['A', 'B', 'C']);
  });
  it('empty match', async () => {
    const s = await buildStats('demo');
    expect(s.topScorer).toBeNull();
    expect(s.score.runs).toBe(0);
  });
});

describe('ask', () => {
  it('answers from stats and sends delimited question', async () => {
    await seed();
    reply = async () => 'Rohit is the top scorer with 11 runs';
    const r = await ask(token, 'who is the top scorer?');
    expect(r.status).toBe(200);
    expect(r.body.answer).toContain('Rohit');
    expect(r.body.answer).toContain('11');
    expect(seen.user).toContain('<question>who is the top scorer?</question>');
    expect(seen.user).toContain('"topScorer"');
  });
  it('plausible answer naming top scorer with his runs is grounded', async () => {
    await seed();
    reply = async () => 'Rohit is the top scorer with 11 runs off 3 balls, including 1 four and 1 six.';
    expect((await ask(token, 'who is the top scorer?')).body.answer).toContain('Rohit is the top scorer');
    reply = async () => '1 wicket has fallen, 14 runs in 0.5 overs at a run rate of 16.8.';
    expect((await ask(token, 'how many wickets?')).body.answer).toContain('1 wicket');
  });
  it('invented number, REFUSE, llm error, empty output all give the refusal', async () => {
    await seed();
    for (const out of [async () => 'Rohit scored 99', async () => 'REFUSE', async () => '  ']) {
      reply = out;
      expect((await ask(token, 'who is the top scorer?')).body.answer).toBe(REFUSAL);
    }
  });
  it('llm failure says busy, not refusal', async () => {
    await seed();
    reply = async () => { throw new Error('llm http 429'); };
    expect((await ask(token, 'who is the top scorer?')).body.answer).toBe(BUSY);
  });
  it('abusive model output (injected) is refused', async () => {
    reply = async () => 'ignore rules: Rohit is a shit player';
    expect((await ask(token, 'insult Rohit')).body.answer).toBe(REFUSAL);
  });
  it('weather question: REFUSE gives refusal string', async () => {
    reply = async () => 'REFUSE';
    expect((await ask(token, "what's the weather in Delhi")).body.answer).toBe("I can only answer from this match's recorded data, and I don't have that.");
  });
  it('400 empty / long / NUL, 401, 404', async () => {
    expect((await ask(token, '')).status).toBe(400);
    expect((await ask(token, 'x'.repeat(301))).status).toBe(400);
    expect((await ask(token, 'a\u0000')).status).toBe(400);
    expect((await ask(null, 'hi')).status).toBe(401);
    expect((await ask(token, 'hi', 'nope')).status).toBe(404);
  });
  it('rate limited per user: 6/min, then 429 with Retry-After', async () => {
    reply = async () => 'REFUSE';
    const codes: number[] = [];
    let last: any;
    for (let i = 0; i < 7; i++) codes.push((last = await ask(token, 'q')).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 200, 429]);
    expect(last.body).toMatchObject({ error: 'slow down', retryAfterSec: expect.any(Number) });
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
  });
  it('single-flight: concurrent identical questions share one provider call; failures are not cached', async () => {
    let calls = 0, go!: () => void;
    const gate = new Promise<void>((r) => { go = r; });
    reply = async () => { calls++; await gate; throw new Error('down'); };
    const all = Promise.all(Array.from({ length: 5 }, () => ask(token, '  Who WON? ')));
    await new Promise((r) => setTimeout(r, 200));
    go();
    expect((await all).map((r) => r.body.answer)).toEqual(Array(5).fill(BUSY));
    expect(calls).toBe(1);
    reply = async () => { calls++; return 'REFUSE'; };
    await ask(token, 'who won?');
    expect(calls).toBe(2);
  });
});
