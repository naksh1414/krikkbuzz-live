import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { appendBall, ballsSince } = await import('../src/matches/ballStore.js');
const { matchResult } = await import('../src/sim/outcomes.js');
const { targetCycle } = await import('../src/predictions/scoring.js');
const { archiveCycle, pairFor } = await import('../src/sim/lifecycle.js');
const { createSimulator } = await import('../src/sim/simulator.js');
const { settleCycle } = await import('../src/predictions/service.js');
const { createSeededRng } = await import('../src/sim/rng.js');

type B = { cycle: number; innings: 1 | 2; over: number; legal: boolean; runsBat: number; extras: number; wicket: boolean };
const ball = (innings: 1 | 2, over: number, o: Partial<B> = {}): B => ({ cycle: 0, innings, over, legal: true, runsBat: 0, extras: 0, wicket: false, ...o });
const innings = (i: 1 | 2, overs: number, runsEach: number) => Array.from({ length: overs * 6 }, (_, k) => ball(i, Math.floor(k / 6), { runsBat: runsEach }));

describe('matchResult', () => {
  it('chase passed mid-over ends the match at that ball', () => {
    const first = innings(1, 20, 1); // 120
    const two = [...innings(2, 10, 2), ball(2, 10, { runsBat: 1 })]; // 121 off 61
    expect(matchResult([...first, ...two.slice(0, -1)], 'India', 'Australia')).toBeNull(); // 120: level, still on
    expect(matchResult([...first, ...two], 'India', 'Australia')).toEqual({ result: 'Australia won by 10 wickets (59 balls left)', winner: 'b' });
  });
  it('defended total, tie, all out, still on', () => {
    const first = innings(1, 20, 1);
    expect(matchResult([...first, ...innings(2, 20, 0)], 'India', 'Australia')).toEqual({ result: 'India won by 120 runs', winner: 'a' });
    expect(matchResult([...first, ...innings(2, 20, 1)], 'A', 'B')).toEqual({ result: 'Match tied', winner: null });
    const out = Array.from({ length: 10 }, () => ball(2, 0, { wicket: true }));
    expect(matchResult([...first, ...out], 'India', 'Australia')!.result).toBe('India won by 120 runs');
    expect(matchResult(first, 'A', 'B')).toBeNull(); // innings 2 not started
    expect(matchResult(Array.from({ length: 10 }, () => ball(1, 0, { wicket: true })), 'A', 'B')).toBeNull(); // all out in innings 1
  });
});

describe('targetCycle', () => {
  const first = innings(1, 20, 1);
  it('future overs in the current cycle, started or past ones locked', () => {
    expect(targetCycle([], 1, 0)).toBe(0);
    expect(targetCycle(first.slice(0, 7), 1, 1)).toBeNull(); // over 1 started
    expect(targetCycle(first.slice(0, 7), 1, 2)).toBe(0);
    expect(targetCycle(first.slice(0, 7), 1, 0)).toBeNull();
  });
  it('innings break: innings 2 over 0 open, innings 1 closed', () => {
    expect(targetCycle(first, 2, 0)).toBe(0);
    expect(targetCycle(first.slice(0, -1), 2, 0)).toBe(0); // last ball of innings 1 still to come
    expect(targetCycle(first, 1, 19)).toBeNull();
    const allOut = Array.from({ length: 10 }, () => ball(1, 0, { wicket: true }));
    expect(targetCycle(allOut, 1, 5)).toBeNull(); // never bowled
    expect(targetCycle(allOut, 2, 0)).toBe(0);
  });
  it('next match: over 0 opens during the chase; after the result every position is the next cycle', () => {
    const chase = [...first, ...innings(2, 5, 1)];
    expect(targetCycle(chase, 1, 0)).toBe(1);
    expect(targetCycle(chase, 1, 3)).toBeNull();
    const won = [...chase, ball(2, 5, { runsBat: 91 })]; // 121
    expect(matchResult(won, 'A', 'B')).not.toBeNull();
    expect(targetCycle(won, 1, 0)).toBe(1);
    expect(targetCycle(won, 2, 19)).toBe(1);
  });
});

describe('pairFor', () => {
  it('deterministic, two different nations, a new pair each cycle', () => {
    for (const id of ['demo', 'live-ind-eng']) {
      for (let c = 0; c < 50; c++) {
        const [a, b] = pairFor(id, c);
        expect(a).not.toBe(b);
        expect(pairFor(id, c)).toEqual([a, b]);
        expect(pairFor(id, c + 1)).not.toEqual([a, b]);
      }
    }
    const ids = ['demo', 'live-ind-eng', 'live-aus-sa', 'live-pak-nz'];
    expect(new Set(ids.map((id) => pairFor(id, 3)[0])).size).toBe(4); // same cycle, four different home sides
  });
});

const app = buildApp({ authLimiter: { allow: () => true } });
beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries, over_summaries, squad_players RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

// bowl demo until the first match ends
async function playToEnd(sent: any[]) {
  const sim = createSimulator('demo', createSeededRng(5), appendBall, { broadcast: (_m, msg) => sent.push(msg) });
  for (;;) { const r = await sim.run(1); if (r.ended) return { sim, ended: r.ended }; }
}

describe('match end', () => {
  it('archives the cycle, broadcasts match_end once, next match gets new teams and squads, seq keeps going', async () => {
    const sent: any[] = [];
    const { sim, ended } = await playToEnd(sent);
    const live = await ballsSince('demo', 0);
    expect(ended).toMatchObject({ type: 'match_end', matchId: 'demo', cycle: 0, archivedId: 'demo-c0' });
    expect(ended.result).toMatch(/^(India won by \d+ runs|Australia won by \d+ wickets \(\d+ balls left\)|Match tied)$/);
    expect(sent.filter((m) => m.type === 'match_end')).toEqual([ended]);

    const list = (await request(app).get('/api/matches')).body.matches;
    const arc = list.find((m: any) => m.id === 'demo-c0');
    expect(arc).toMatchObject({ status: 'completed', result: ended.result, title: 'India vs Australia, T20' });
    const ab = await ballsSince('demo-c0', 0);
    expect(ab.map((b) => b.seq)).toEqual(live.map((_, i) => i + 1));
    expect(ab.map((b) => b.batter)).toEqual(live.map((b) => b.batter));
    expect((await request(app).get('/api/matches/demo-c0/scorecard')).body.innings).toHaveLength(2);
    expect((await request(app).get('/api/matches/demo-c0')).body.teams.a.players).toHaveLength(11);
    const overs = new Set(live.map((b) => `${b.innings}-${b.over}`)).size;
    expect((await request(app).get('/api/matches/demo-c0/over-summaries')).body.summaries).toHaveLength(overs);
    expect((await request(app).get('/api/matches/demo-c0/summaries')).body.summaries).toHaveLength(2);
    expect((await pool.query("SELECT result FROM matches WHERE id='demo'")).rows[0].result).toBe(ended.result); // shown in the pause

    const r = await sim.run(3);
    const after = await ballsSince('demo', 0);
    expect(after.map((b) => b.seq)).toEqual(after.map((_, i) => i + 1)); // never resets
    expect(after.slice(-3).every((b) => b.cycle === 1 && b.innings === 1)).toBe(true);
    expect(r.ended).toBeUndefined();
    const d = (await request(app).get('/api/matches/demo')).body;
    expect([d.teams.a.name, d.teams.b.name]).toEqual(pairFor('demo', 1));
    expect(d.result).toBeNull();
    expect(d.innings).toHaveLength(1); // current cycle only
    const names = d.teams.a.players.map((p: any) => p.name);
    expect(after.slice(-3).every((b) => names.includes(b.batter))).toBe(true);
    expect((await request(app).get('/api/matches/demo/scorecard')).body.innings[0].batting.length).toBe(11);
    expect(sent.filter((m) => m.type === 'match_end')).toHaveLength(1);
  }, 30000);

  it('idempotent archive; a crash between end and archive is redone on the next run', async () => {
    const sent: any[] = [];
    const { ended } = await playToEnd(sent);
    expect((await archiveCycle('demo', 0, ended.result)).fresh).toBe(false);
    for (const t of ['summaries', 'over_summaries', 'balls', 'squad_players']) await pool.query(`DELETE FROM ${t} WHERE match_id='demo-c0'`);
    await pool.query("DELETE FROM matches WHERE id='demo-c0'");
    const again: any[] = [];
    const sim = createSimulator('demo', createSeededRng(6), appendBall, { broadcast: (_m, msg) => again.push(msg) }); // fresh process
    await sim.run(1);
    expect(again.filter((m) => m.type === 'match_end')).toHaveLength(1);
    expect((await ballsSince('demo-c0', 0)).length).toBeGreaterThan(100);
    expect((await ballsSince('demo', 0)).at(-1)!.cycle).toBe(1);
  }, 30000);

  it('keeps the newest 6 archives per live match, never the samples', async () => {
    for (let c = 0; c < 9; c++) await archiveCycle('live-aus-sa', c, 'x');
    await archiveCycle('demo', 0, 'x');
    const ids = (await pool.query("SELECT id FROM matches WHERE status='completed' ORDER BY id")).rows.map((r) => r.id);
    expect(ids.filter((i) => i.startsWith('live-aus-sa-c'))).toEqual(['live-aus-sa-c3', 'live-aus-sa-c4', 'live-aus-sa-c5', 'live-aus-sa-c6', 'live-aus-sa-c7', 'live-aus-sa-c8']);
    expect(ids).toContain('demo-c0');
    expect(ids).toEqual(expect.arrayContaining(['ind-aus-1', 'eng-sa-2', 'pak-nz-3', 'ind-sl-4', 'aus-eng-5']));
  });
});

describe('predictions across the boundary', () => {
  let n = 0;
  const user = async () => (await request(app).post('/api/auth/signup').send({ email: `p${++n}@x.com`, name: `P${n}`, password: 'password1' })).body.token as string;
  const predict = (t: string, body: object) => request(app).post('/api/matches/demo/predictions').set('Authorization', `Bearer ${t}`).send(body);
  const add = async (bs: B[]) => { for (const b of bs) await appendBall('demo', { ...b, ballInOver: 1, extraType: null, batter: 'a', bowler: 'b' }); };

  it('innings break, over 21 rejected, result pause goes to the next cycle, leftovers settled', async () => {
    const t = await user();
    await add(innings(1, 20, 1));
    expect((await predict(t, { innings: 2, over: 0, bucket: '0-5' })).body.prediction).toMatchObject({ cycle: 0, innings: 2, over: 0 });
    expect((await predict(t, { innings: 2, over: 20, bucket: '0-5' })).status).toBe(400);
    expect((await predict(t, { innings: 1, over: 19, bucket: '0-5' })).status).toBe(423);
    expect((await predict(t, { innings: 2, over: 18, bucket: '0-5' })).status).toBe(201); // never bowled: 0
    await add([...innings(2, 1, 6), ball(2, 1, { runsBat: 6 }), ...Array.from({ length: 13 }, () => ball(2, 1, { legal: false, extras: 1 }))]); // 55, still on
    expect((await predict(t, { innings: 2, over: 1, bucket: '11+' })).status).toBe(423);
    await add(Array.from({ length: 71 }, () => ball(2, 1, { legal: false, extras: 1 }))); // 121 in over 1, ball 1
    const p = await predict(t, { innings: 1, over: 0, bucket: '6-10' });
    expect(p.status).toBe(201);
    expect(p.body.prediction.cycle).toBe(1);
    await settleCycle('demo', 0);
    const rows = (await pool.query('SELECT cycle, innings, over, points FROM predictions ORDER BY cycle, innings, over')).rows;
    expect(rows).toEqual([
      { cycle: 0, innings: 2, over: 0, points: 0 }, // 36 runs vs 0-5
      { cycle: 0, innings: 2, over: 18, points: 0 },
      { cycle: 1, innings: 1, over: 0, points: null },
    ]);
  }, 30000);
});
