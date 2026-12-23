import { beforeAll, beforeEach, afterAll, afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { appendBall } = await import('../src/matches/ballStore.js');
const { startSummaries, highlightsFromBalls } = await import('../src/ai/summary.js');

const app = buildApp();
const nb = (o: Record<string, unknown> = {}) => ({ cycle: 0, innings: 1 as const, over: 0, ballInOver: 1, legal: true, runsBat: 4, extras: 0, extraType: null, wicket: false, batter: 'Rohit', bowler: 'Babar', ...o });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (f: () => boolean, ms = 2000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(5); };
const sent: any[] = [];
const out = { broadcast: (m: string, msg: any) => sent.push([m, msg]) };
let stop = () => {};
const endBall = () => appendBall('demo', nb({ over: 19, ballInOver: 6 }));

beforeAll(migrate);
beforeEach(async () => {
  sent.length = 0;
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterEach(() => stop());
afterAll(() => pool.end());

describe('summaries', () => {
  it('highlightsFromBalls: totals, top scorer, best bowler', () => {
    const balls = [nb({ runsBat: 6 }), nb({ runsBat: 1, batter: 'Gill' }), nb({ runsBat: 0, wicket: true, batter: 'Gill' })] as any[];
    const h = highlightsFromBalls(balls);
    expect(h).toEqual([expect.stringContaining('7/1'), 'Rohit top scored with 6.', 'Babar took 1 wickets.']);
  });
  it('good stub: 3 grounded highlights stored, broadcast, served', async () => {
    stop = startSummaries({ complete: async () => JSON.stringify({ highlights: ['Rohit top scored with 4', 'Babar bowled well', 'Innings closed'] }) }, out);
    await endBall();
    await waitFor(() => sent.length === 1);
    expect(sent[0][1]).toEqual({ type: 'summary', cycle: 0, innings: 1, highlights: ['Rohit top scored with 4', 'Babar bowled well', 'Innings closed'] });
    const r = await request(app).get('/api/matches/demo/summaries');
    expect(r.body.summaries).toHaveLength(1);
    expect(r.body.summaries[0]).toMatchObject({ innings: 1, highlights: ['Rohit top scored with 4', 'Babar bowled well', 'Innings closed'] });
  });
  it('2 highlights from llm gives template with 3', async () => {
    stop = startSummaries({ complete: async () => JSON.stringify({ highlights: ['a', 'b'] }) }, out);
    await endBall();
    await waitFor(() => sent.length === 1);
    expect(sent[0][1].highlights).toHaveLength(3);
    expect(sent[0][1].highlights[0]).toContain('4/0');
  });
  it('ungrounded number, bad json, llm error all give template', async () => {
    for (const reply of [async () => JSON.stringify({ highlights: ['scored 99', 'b', 'c'] }), async () => 'nope', async () => { throw new Error('x'); }]) {
      sent.length = 0;
      await pool.query('TRUNCATE balls, summaries');
      stop = startSummaries({ complete: reply }, out);
      await endBall();
      await waitFor(() => sent.length === 1);
      stop();
      expect(sent[0][1].highlights).toHaveLength(3);
      expect(sent[0][1].highlights.join(' ')).not.toContain('99');
    }
  });
  it('fires on 10th wicket, not before, and not for mid-innings balls', async () => {
    stop = startSummaries({ complete: async () => 'nope' }, out);
    for (let i = 0; i < 9; i++) await appendBall('demo', nb({ wicket: true, runsBat: 0, over: i }));
    await appendBall('demo', nb({ over: 3 }));
    await sleep(100);
    expect(sent).toHaveLength(0);
    await appendBall('demo', nb({ wicket: true, runsBat: 0, over: 9 }));
    await waitFor(() => sent.length === 1);
    expect(sent[0][1].innings).toBe(1);
  });
  it('is idempotent per innings', async () => {
    stop = startSummaries({ complete: async () => 'nope' }, out);
    await endBall();
    await waitFor(() => sent.length === 1);
    await endBall();
    await sleep(150);
    expect(sent).toHaveLength(1);
  });
  it('404 for unknown match', async () => {
    expect((await request(app).get('/api/matches/nope/summaries')).status).toBe(404);
  });
});
