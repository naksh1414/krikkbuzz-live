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
const { overData, templateOverSummary, startOverSummaries, summariseOver } = await import('../src/ai/overSummary.js');

const ball = (o: Record<string, unknown> = {}) => ({ matchId: 'demo', seq: 0, cycle: 0, innings: 1 as const, over: 6, ballInOver: 1, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'Arjun Verma', nonStriker: 'Gill', bowler: 'Fenwick', commentary: null, ...o }) as any;
const over = (runs: number[], o: Record<string, unknown> = {}) => runs.map((r, i) => ball({ runsBat: r, ballInOver: i + 1, ...o }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (f: () => boolean, ms = 2000) => { const t = Date.now(); while (!f() && Date.now() - t < ms) await sleep(5); };
const sent: any[] = [];
const out = { broadcast: (_m: string, msg: any) => sent.push(msg) };
let stop = () => {};

beforeAll(migrate);
beforeEach(async () => {
  sent.length = 0;
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterEach(() => stop());
afterAll(() => pool.end());

describe('template text', () => {
  it('wicket over with boundaries', () => {
    const b = [...over([1, 4, 6, 0, 1], { over: 6 }), ball({ ballInOver: 6, wicket: true, over: 6 })];
    expect(templateOverSummary(overData(b, 6, 'India'))).toBe('End of over 7: 12 runs and a wicket off Fenwick. Arjun Verma hit a four and a six; India are 12/1.');
  });
  it('maiden', () => {
    expect(templateOverSummary(overData(over([0, 0, 0, 0, 0, 0]), 6, 'India'))).toBe('End of over 7: a maiden from Fenwick. India are 0/0.');
  });
  it('singular run, no team', () => {
    expect(templateOverSummary(overData(over([1, 0, 0, 0, 0, 0]), 6, null))).toBe('End of over 7: 1 run off Fenwick. Score 1/0.');
  });
});

describe('summariseOver', () => {
  const play = async (b: any[]) => { for (const x of b) await appendBall('demo', x); };
  it('grounded ai text is stored and broadcast', async () => {
    await play(over([1, 4, 0, 0, 0, 1]));
    const llm = { complete: async () => 'Tidy over from Fenwick, 6 runs and a four in over 7!' };
    await summariseOver(llm, out, 'demo', 0, 1, 6);
    expect(sent).toEqual([{ type: 'over_summary', matchId: 'demo', cycle: 0, innings: 1, over: 6, text: 'Tidy over from Fenwick, 6 runs and a four in over 7!', runs: 6, wickets: 0, score: { runs: 6, wickets: 0, overs: '1.0' }, source: 'ai' }]);
  });
  it('ungrounded, too long, failing and hung llm all fall back to the template', async () => {
    await play(over([1, 4, 0, 0, 0, 1]));
    const tpl = 'End of over 7: 6 runs off Fenwick. Arjun Verma hit a four; India are 6/0.';
    for (const [i, complete] of ([
      async () => 'A huge 99 runs came in over 7',
      async () => Array(50).fill('word').join(' '),
      async () => { throw new Error('boom'); },
      () => new Promise<string>(() => {}),
    ] as const).entries()) {
      sent.length = 0;
      await pool.query('DELETE FROM over_summaries WHERE match_id=\'demo\'');
      await summariseOver({ complete }, out, 'demo', 0, 1, 6, 40);
      expect(sent[0], String(i)).toMatchObject({ source: 'template', text: tpl });
    }
  });
  it('is stored once; repeat does nothing', async () => {
    await play(over([1, 0, 0, 0, 0, 0]));
    await summariseOver({ complete: async () => { throw new Error('x'); } }, out, 'demo', 0, 1, 6);
    await summariseOver({ complete: async () => { throw new Error('x'); } }, out, 'demo', 0, 1, 6);
    expect(sent).toHaveLength(1);
    expect((await pool.query('SELECT 1 FROM over_summaries WHERE match_id=\'demo\'')).rowCount).toBe(1);
  });
  it('empty over gets nothing', async () => {
    await summariseOver({ complete: async () => 'x' }, out, 'demo', 0, 1, 3);
    expect(sent).toHaveLength(0);
  });
  it('listener: append never waits for the llm; summary lands after the 6th legal ball', async () => {
    stop = startOverSummaries({ complete: () => new Promise(() => {}) }, out, 50);
    const t = Date.now();
    await play(over([0, 1, 0, 0, 0, 0]));
    expect(Date.now() - t).toBeLessThan(500);
    expect(sent).toHaveLength(0);
    await waitFor(() => sent.length === 1);
    expect(sent[0]).toMatchObject({ type: 'over_summary', over: 6, source: 'template' });
  });
  it('tenth wicket closes a partial over', async () => {
    stop = startOverSummaries({ complete: async () => { throw new Error('x'); } }, out);
    await play([...Array.from({ length: 9 }, (_, i) => ball({ over: i % 3, ballInOver: 1, wicket: true })), ball({ over: 3, ballInOver: 1, wicket: true })]);
    await waitFor(() => sent.length === 1);
    expect(sent[0]).toMatchObject({ over: 3, wickets: 1, score: { wickets: 10 } });
  });
});

describe('GET /api/matches/:id/over-summaries', () => {
  const app = buildApp({ authLimiter: { allow: () => true } });
  it('returns the latest cycle only, in order; public', async () => {
    await appendBall('demo', ball({ cycle: 0 }));
    await appendBall('demo', ball({ cycle: 1 }));
    await summariseOver({ complete: async () => { throw new Error('x'); } }, undefined, 'demo', 0, 1, 6);
    await summariseOver({ complete: async () => { throw new Error('x'); } }, undefined, 'demo', 1, 1, 6);
    const r = await request(app).get('/api/matches/demo/over-summaries').expect(200);
    expect(r.body.summaries).toHaveLength(1);
    expect(r.body.summaries[0]).toMatchObject({ matchId: 'demo', cycle: 1, innings: 1, over: 6, source: 'template', runs: 0, wickets: 0, score: { runs: 0, wickets: 0, overs: '0.1' } });
    await request(app).get('/api/matches/nope/over-summaries').expect(404);
  });
  it('seeded completed matches have a line for every over', async () => {
    const r = await request(app).get('/api/matches/ind-aus-1/over-summaries').expect(200);
    expect(r.body.summaries.filter((s: any) => s.innings === 1)).toHaveLength(20);
    expect(r.body.summaries.every((s: any) => s.source === 'template')).toBe(true);
  });
});
