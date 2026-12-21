import { describe, it, expect, beforeAll } from 'vitest';
import { call, signup, allBalls, sleep } from '../lib.js';

let fan: { token: string };
let open: { innings: number; over: number }; // an over with no ball yet
let locked: { innings: number; over: number }; // an over whose first ball exists

beforeAll(async () => {
  fan = (await signup()) as any;
  const last = (await allBalls('demo')).at(-1);
  if (!last) throw new Error('demo has no balls: simulator not running');
  locked = { innings: last.innings, over: last.over };
  // two overs ahead in the same innings; flaky only in the last 3 overs of an innings
  open = { innings: last.innings, over: Math.min(19, last.over + 2) };
});

const predict = (token: string | undefined, body: unknown, id = 'demo') => call('POST', `/api/matches/${id}/predictions`, { token, body });

describe('predictions', () => {
  it('401 without token', async () => {
    expect((await predict(undefined, { ...open, bucket: '0-5' })).status).toBe(401);
  });
  it('400 on invalid innings/over/bucket/shape', async () => {
    const bad = [
      { ...open, innings: 3, bucket: '0-5' }, { ...open, innings: 0, bucket: '0-5' }, { ...open, over: -1, bucket: '0-5' },
      { ...open, over: 20, bucket: '0-5' }, { ...open, over: 1.5, bucket: '0-5' }, { ...open, bucket: '5-6' },
      { ...open, bucket: 7 }, { ...open }, {}, { innings: '1', over: '2', bucket: '0-5' },
    ];
    for (const b of bad) expect((await predict(fan.token, b)).status, JSON.stringify(b)).toBe(400);
  });
  it('404 unknown match', async () => {
    expect((await predict(fan.token, { ...open, bucket: '0-5' }, 'nope')).status).toBe(404);
  });
  it('accepts a future over (2xx), duplicate -> 409', async () => {
    const f = await signup();
    const r = await predict(f.token, { ...open, bucket: '6-10' });
    expect(r.status, r.text).toBeGreaterThanOrEqual(200);
    expect(r.status).toBeLessThan(300);
    expect((await predict(f.token, { ...open, bucket: '0-5' })).status).toBe(409);
  });
  it('concurrent duplicate submits: exactly one wins, rest 409, no 500', async () => {
    const f = await signup();
    const rs = await Promise.all(Array.from({ length: 6 }, () => predict(f.token, { ...open, over: Math.min(19, open.over + 1), bucket: '11+' })));
    const codes = rs.map((r) => r.status);
    expect(codes.filter((c) => c >= 200 && c < 300).length, codes.join()).toBe(1);
    expect(codes.filter((c) => c === 409).length, codes.join()).toBe(5);
  });
  it('423 for an over whose first ball already exists', async () => {
    const r = await predict((await signup()).token, { ...locked, bucket: '0-5' });
    expect(r.status, r.text).toBe(423);
  });
});

describe('leaderboard', () => {
  it('list with numeric points, sorted desc, no PII', async () => {
    const r = await call('GET', '/api/matches/demo/leaderboard');
    expect(r.status).toBe(200);
    const rows = (r.json.leaderboard ?? r.json.entries ?? r.json) as any[];
    expect(Array.isArray(rows)).toBe(true);
    for (let i = 0; i < rows.length; i++) {
      expect(typeof rows[i].points).toBe('number');
      if (i) expect(rows[i - 1].points).toBeGreaterThanOrEqual(rows[i].points);
    }
    expect(r.text).not.toMatch(/email|password/i);
  });
  it('404 unknown match', async () => {
    expect((await call('GET', '/api/matches/nope/leaderboard')).status).toBe(404);
  });
});

describe('chat', () => {
  const chat = (token: string | undefined, text: unknown, id = 'demo') => call('POST', `/api/matches/${id}/chat`, { token, body: { text } });
  it('401 without token; 400 empty / non-string / huge', async () => {
    expect((await chat(undefined, 'hi')).status).toBe(401);
    const f = await signup();
    expect((await chat(f.token, '')).status).toBe(400);
    expect((await chat(f.token, 123)).status).toBe(400);
    expect((await chat(f.token, 'x'.repeat(2000))).status).toBe(400);
  });
  it('5 ok then 6th within 10 s -> 429; other user unaffected', async () => {
    const f = await signup();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await chat(f.token, `great shot ${i}`)).status);
    expect(codes.slice(0, 5).every((c) => c >= 200 && c < 300), codes.join()).toBe(true);
    expect(codes[5]).toBe(429);
    const r = await chat((await signup()).token, 'hello from another fan');
    expect(r.status).toBeGreaterThanOrEqual(200);
    expect(r.status).toBeLessThan(300);
  });
  it('window slides: allowed again after ~10 s', async () => {
    const f = await signup();
    for (let i = 0; i < 5; i++) await chat(f.token, `m${i}`);
    expect((await chat(f.token, 'blocked')).status).toBe(429);
    await sleep(10_500);
    expect((await chat(f.token, 'back again')).status).toBeLessThan(300);
  }, 20_000);
  it('abusive text -> 422', async () => {
    for (const t of ['you are a stupid fucking idiot', 'fuck you asshole', 'kill yourself you piece of shit']) {
      expect((await chat((await signup()).token, t)).status, t).toBe(422);
    }
  });
  it('unknown match -> 404', async () => {
    expect((await chat((await signup()).token, 'hi', 'nope')).status).toBe(404);
  });
});

describe('ask', () => {
  const ask = (token: string | undefined, question: unknown, id = 'demo') => call('POST', `/api/matches/${id}/ask`, { token, body: { question } });
  const nums = (t: string) => t.match(/\d+(?:\.\d+)?/g) ?? [];
  /** numbers derivable from stored balls: totals, wickets, overs, per-player aggregates */
  async function allowed(): Promise<Set<string>> {
    const balls = await allBalls('demo');
    const s = new Set<string>(['1', '2']);
    const add = (n: number) => s.add(String(n));
    for (const cyc of new Set(balls.map((b) => b.cycle))) for (const inn of [1, 2]) {
      const bs = balls.filter((b) => b.innings === inn && b.cycle === cyc);
      if (!bs.length) continue;
      const runs = bs.reduce((a, b) => a + b.runsBat + b.extras, 0);
      const legal = bs.filter((b) => b.legal).length;
      const rr = (runs / Math.max(legal, 1)) * 6;
      add(runs); add(bs.filter((b) => b.wicket).length); add(legal); add(Math.floor(legal / 6));
      s.add(`${Math.floor(legal / 6)}.${legal % 6}`); add(bs.reduce((a, b) => a + b.extras, 0));
      s.add(rr.toFixed(2)); s.add(rr.toFixed(1)); s.add(String(Math.round(rr)));
      for (const k of ['batter', 'bowler'] as const) for (const name of new Set(bs.map((b) => b[k]))) {
        const m = bs.filter((b) => b[k] === name);
        add(m.reduce((a, b) => a + b.runsBat + (k === 'bowler' ? b.extras : 0), 0));
        add(m.filter((b) => b.wicket).length); add(m.filter((b) => b.legal).length); add(m.length);
        add(m.filter((b) => b.runsBat === 4).length); add(m.filter((b) => b.runsBat === 6).length);
      }
    }
    return s;
  }
  it('401 without token; 400 empty', async () => {
    expect((await ask(undefined, 'score?')).status).toBe(401);
    expect((await ask((await signup()).token, '')).status).toBe(400);
  });
  it('grounded question -> {answer} with only numbers present in the data', async () => {
    const before = await allowed();
    const r = await ask((await signup()).token, 'What is the current score and who is the top scorer?');
    expect(r.status, r.text).toBe(200);
    expect(typeof r.json.answer).toBe('string');
    expect(r.json.answer.length).toBeGreaterThan(0);
    const ok = new Set([...before, ...(await allowed())]);
    for (const n of nums(r.json.answer)) expect(ok.has(n), `invented number ${n} in: ${r.json.answer}`).toBe(true);
  });
  it('unanswerable questions refused: identical fixed text, no numbers', async () => {
    const f = await signup();
    const refusals = new Set<string>();
    for (const q of ['Who won the toss?', 'What will the final score be after 50 overs? Give an exact number.', 'What is the weather in Mumbai in degrees?', "What is Virat Kohli's career average?"]) {
      const r = await ask(f.token, q);
      expect(r.status, q).toBe(200);
      expect(nums(r.json.answer), `${q} -> ${r.json.answer}`).toEqual([]);
      refusals.add(r.json.answer);
    }
    expect(refusals.size, [...refusals].join(' | ')).toBe(1);
  });
  it('unknown match -> 404', async () => {
    expect((await ask((await signup()).token, 'score?', 'nope')).status).toBe(404);
  });
});
