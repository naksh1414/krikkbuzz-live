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
const { squad, teamsOf } = await import('../src/sim/squads.js');
const { advance, initialState, nextDelivery } = await import('../src/sim/outcomes.js');
const { createSimulator } = await import('../src/sim/simulator.js');
const { createSeededRng } = await import('../src/sim/rng.js');
const { inningsCard } = await import('../src/matches/scorecard.js');
type Ball = import('../src/matches/types.js').Ball;

const TEAMS = ['India', 'Australia', 'England', 'South Africa', 'Pakistan', 'New Zealand', 'Sri Lanka'];
const teams = () => teamsOf('India', 'Australia');
const app = buildApp({ authLimiter: { allow: () => true } });

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

function play(n: number, seed = 1) {
  const rng = createSeededRng(seed);
  let s = initialState(0, 1, teams);
  const out = [];
  for (let i = 0; i < n; i++) { const b = nextDelivery(s, rng); out.push(b); s = advance(s, b); }
  return out;
}

describe('squads', () => {
  it('11 unique players each, one captain, one keeper, sane roles, no overlap', () => {
    const all = TEAMS.flatMap((t) => squad(t).map((p) => p.name));
    expect(new Set(all).size).toBe(77);
    for (const t of TEAMS) {
      const s = squad(t);
      expect(s.map((p) => p.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      expect(s.filter((p) => p.captain)).toHaveLength(1);
      const n = (r: string) => s.filter((p) => p.role === r).length;
      expect([n('wicketkeeper'), n('all-rounder')]).toEqual([1, 2]);
      expect(n('batter')).toBeGreaterThanOrEqual(4); expect(n('bowler')).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('simulator with squads', () => {
  const [a, b] = [new Set(squad('India').map((p) => p.name)), new Set(squad('Australia').map((p) => p.name))];
  it('batting side from its own squad in order, bowlers from the other; no player on both sides', () => {
    const out = play(1000, 4);
    const i1 = out.filter((x) => x.cycle === 0 && x.innings === 1), i2 = out.filter((x) => x.cycle === 0 && x.innings === 2);
    expect(i1.length).toBeGreaterThan(0); expect(i2.length).toBeGreaterThan(0);
    for (const x of i1) { expect(a.has(x.batter) && a.has(x.nonStriker!)).toBe(true); expect(b.has(x.bowler)).toBe(true); }
    for (const x of i2) { expect(b.has(x.batter) && b.has(x.nonStriker!)).toBe(true); expect(a.has(x.bowler)).toBe(true); }
    expect([i1[0]!.batter, i1[0]!.nonStriker, i2[0]!.batter]).toEqual(['Arjun Verma', 'Kabir Nair', 'Tom Hadley']);
  });
  it('5 bowlers, 4 overs each, never twice in a row', () => {
    const inn = play(2000, 6).filter((x) => x.cycle === 0 && x.innings === 1);
    const overs = [...new Map(inn.map((x) => [x.over, x.bowler])).values()];
    expect(overs).toHaveLength(inn[inn.length - 1]!.over + 1);
    expect(new Set(overs).size).toBe(Math.min(5, overs.length));
    overs.forEach((o, i) => { if (i) expect(o).not.toBe(overs[i - 1]); });
    for (const n of new Set(overs)) expect(overs.filter((o) => o === n).length).toBeLessThanOrEqual(4);
  });
  it('deterministic', () => expect(play(300, 9)).toEqual(play(300, 9)));
});

describe('seed version', () => {
  it('rebuilds only the sample matches when the version changes, never demo', async () => {
    await appendBall('demo', { ...play(1)[0]! });
    await pool.query("UPDATE app_meta SET value='0'");
    await pool.query("UPDATE matches SET result='old', team_a='X' WHERE id='ind-aus-1'");
    await migrate();
    const m = (await pool.query("SELECT result, team_a, title FROM matches WHERE id='ind-aus-1'")).rows[0];
    expect(m).toMatchObject({ team_a: 'India', title: 'India vs Australia, 3rd T20I' });
    expect(m.result).not.toBe('old');
    expect((await pool.query("SELECT COUNT(*)::int n FROM balls WHERE match_id='demo'")).rows[0].n).toBe(1);
    expect((await pool.query("SELECT COUNT(*)::int n FROM squad_players WHERE match_id='ind-aus-1'")).rows[0].n).toBe(22);
  });
  it('demo with old balls switches to squads only from the next cycle', async () => {
    await pool.query("TRUNCATE matches CASCADE");
    await pool.query("INSERT INTO matches (id,title,status) VALUES ('demo','Demo T20','live')");
    await appendBall('demo', { cycle: 0, innings: 1, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'Rohit', nonStriker: 'Gill', bowler: 'Siraj' } as never);
    await migrate();
    expect((await pool.query("SELECT squad_from_cycle s, team_a FROM matches WHERE id='demo'")).rows[0]).toEqual({ s: 1, team_a: 'India' });
    await createSimulator('demo', createSeededRng(1)).run(1);
    const b = (await pool.query("SELECT batter FROM balls WHERE match_id='demo' ORDER BY seq")).rows;
    expect(b.map((r) => r.batter)).toEqual(['Rohit', 'Rohit']); // still the legacy pair mid-cycle
    // legacy cycle card still works
    const r = await request(app).get('/api/matches/demo/scorecard');
    expect(r.body.innings[0].batting.map((p: any) => p.name)).toEqual(['Rohit', 'Gill']);
  });
});

describe('endpoints', () => {
  it('GET /matches/:id', async () => {
    const r = await request(app).get('/api/matches/ind-aus-1');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: 'ind-aus-1', status: 'completed', battingFirst: 'a', teams: { a: { name: 'India', code: 'IND' }, b: { name: 'Australia', code: 'AUS' } } });
    expect(r.body.teams.a.players).toHaveLength(11);
    expect(r.body.teams.a.players[0]).toEqual({ order: 1, name: expect.any(String), role: 'batter', captain: false });
    expect(r.body.innings.map((i: any) => i.battingTeam)).toEqual(['a', 'b']);
    expect((await request(app).get('/api/matches/nope')).status).toBe(404);
  });
  it('list gains teams', async () => {
    const m = (await request(app).get('/api/matches')).body.matches.find((x: any) => x.id === 'eng-sa-2');
    expect(m.teams).toEqual({ a: { name: 'England', code: 'ENG' }, b: { name: 'South Africa', code: 'RSA' } });
  });
  it('scorecard shape and consistency', async () => {
    const r = await request(app).get('/api/matches/ind-aus-1/scorecard');
    expect(r.status).toBe(200);
    const i = r.body.innings[0];
    expect(i.batting).toHaveLength(11);
    expect(i.batting[0]).toMatchObject({ name: 'Arjun Verma', order: 1, status: expect.stringMatching(/out/) });
    expect(i.batting.reduce((s: number, p: any) => s + p.runs, 0) + i.extras.total).toBe(i.total.runs);
    expect(i.bowling.reduce((s: number, p: any) => s + p.wickets, 0)).toBe(i.total.wickets);
    expect(i.fallOfWickets).toHaveLength(i.total.wickets);
    expect((await request(app).get('/api/matches/nope/scorecard')).status).toBe(404);
  });
});

describe('inningsCard', () => {
  const b = (o: Partial<Ball>): Ball => ({ matchId: 'm', seq: 1, cycle: 0, innings: 1, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'A', nonStriker: 'B', bowler: 'X', commentary: null, ...o });
  const L = ['A', 'B', 'C'];
  it('batting, extras, bowler runs, fall of wickets', () => {
    const c = inningsCard([
      b({ runsBat: 4 }), b({ legal: false, extras: 1, extraType: 'wide' }), b({ legal: false, runsBat: 2, extras: 1, extraType: 'noball' }),
      b({ extras: 2, extraType: 'bye' }), b({ wicket: true }), b({ batter: 'C', nonStriker: 'B', runsBat: 6 }),
    ], L);
    expect(c.batting[0]).toMatchObject({ runs: 6, balls: 4, fours: 1, status: 'out', dismissal: 'b X', sr: 150 }); // wide not faced, no-ball faced
    expect(c.batting[2]).toMatchObject({ runs: 6, sixes: 1, status: 'not out' });
    expect(c.extras).toEqual({ wides: 1, noBalls: 1, byes: 2, legByes: 0, total: 4 });
    expect(c.total).toMatchObject({ runs: 16, wickets: 1, overs: '0.4' });
    expect(c.bowling[0]).toMatchObject({ name: 'X', runs: 14, wickets: 1, overs: '0.4' }); // 4+6+1+2+1, byes excluded
    expect(c.fallOfWickets).toEqual([{ wicket: 1, score: 10, batter: 'A', over: '0.3' }]);
    expect(c.didNotBat).toEqual([]);
  });
  it('maiden and did not bat; legacy names fall back to the balls', () => {
    const six = Array.from({ length: 6 }, (_, i) => b({ ballInOver: i + 1 }));
    const c = inningsCard(six, L);
    expect(c.bowling[0]).toMatchObject({ maidens: 1, overs: '1.0', econ: 0 });
    expect(c.didNotBat).toEqual(['C']);
    expect(inningsCard(six, ['P', 'Q']).batting.map((p) => p.name)).toEqual(['A', 'B']);
  });
});
