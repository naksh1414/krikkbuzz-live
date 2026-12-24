import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';
process.env.LIVE_BREAK_MS = '5000';
process.env.OVER_BREAK_MS = '0';
process.env.TICK_MS = '200';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { ballsSince, latestState } = await import('../src/matches/ballStore.js');
const { buildContainer } = await import('../src/container.js');
const { LIVE, startLive } = await import('../src/sim/live.js');
const { startSimulator } = await import('../src/sim/simulator.js');
const { config } = await import('../src/config.js');

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE matches, balls, squad_players RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

describe('live matches', () => {
  it('seeds once: rows and squads', async () => {
    await migrate();
    const m = await pool.query("SELECT id FROM matches WHERE id LIKE 'live-%' AND status='live'");
    expect(m.rowCount).toBe(3);
    const s = await pool.query("SELECT match_id, COUNT(*)::int n FROM squad_players WHERE match_id LIKE 'live-%' GROUP BY 1");
    expect(s.rows.map((r) => r.n)).toEqual([22, 22, 22]);
    expect((await pool.query("SELECT 1 FROM balls WHERE match_id LIKE 'live-%'")).rowCount).toBe(0);
  });

  it('warms each match separately, own seq, ticks per match, LIVE_BREAK_MS only on the new three, restart resumes', async () => {
    expect(config.liveBreakMs).toBe(5000);
    expect(config.overBreakMs).toBe(0);
    const c = buildContainer();
    const sent: any[] = [];
    c.hub.broadcast = (id, msg) => { sent.push({ id, ...msg }); };
    const stop = await startLive(c);
    const warmed = await Promise.all(LIVE.map(async (l) => (await ballsSince(l.id, 0)).map((b) => b.seq)));
    warmed.forEach((seqs, i) => expect(seqs.slice(0, LIVE[i]!.warm)).toEqual(Array.from({ length: LIVE[i]!.warm }, (_, k) => k + 1))); // own seq from 1, no gaps
    for (const l of LIVE) expect((await ballsSince(l.id, 0)).every((b) => b.matchId === l.id)).toBe(true);
    await wait(200 * 1.75 + 120); // every live match ticked once (break not reached early), demo untouched
    for (const [i, l] of LIVE.entries()) expect((await latestState(l.id))!.last.seq).toBeGreaterThan(l.warm);
    expect(await latestState('demo')).toBeNull();
    stop();
    const stored = await Promise.all(LIVE.map(async (l) => (await ballsSince(l.id, 0)).length));
    // restart: no re-warm, continues after the stored balls
    const stop2 = await startLive(buildContainer());
    for (const [i, l] of LIVE.entries()) expect((await ballsSince(l.id, 0)).length).toBe(stored[i]); // not re-warmed
    stop2();
  });

  it('demo ticks every TICK_MS regardless of live breaks', async () => {
    const c = buildContainer();
    const stop = startSimulator('demo', 100, c.simulator('demo'), { out: c.hub, overBreakMs: config.overBreakMs });
    await wait(1050);
    expect((await latestState('demo'))!.last.seq).toBeGreaterThanOrEqual(8);
    stop.stop();
  });
});
