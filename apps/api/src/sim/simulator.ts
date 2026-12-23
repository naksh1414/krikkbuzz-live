import type { Rng } from '../ports.js';
import { appendBall, latestState } from '../matches/ballStore.js';
import { getMatch } from '../matches/repository.js';
import { advance, nextDelivery, resumeState, type TeamsOf } from './outcomes.js';
import { LEGACY, teamsOf } from './squads.js';

export interface Simulator { run(n: number): Promise<{ inserted: number; lastSeq: number }> }

export function createSimulator(
  matchId: string,
  rng: Rng = Math.random,
  append: typeof appendBall = appendBall,
): Simulator {
  let queue: Promise<unknown> = Promise.resolve(); // one batch at a time per match
  const work = async (n: number) => {
    const cur = await latestState(matchId); // re-read every batch: DB is the source of truth
    const m = await getMatch(matchId);
    const squads: TeamsOf = m?.teamA && m.teamB ? ((a, b, from) => (c) => (c < from ? LEGACY : teamsOf(a, b)))(m.teamA, m.teamB, m.squadFromCycle) : () => LEGACY;
    let s = resumeState(cur?.last ?? null, cur?.wickets ?? 0, squads);
    let lastSeq = cur?.last.seq ?? 0;
    for (let i = 0; i < n; i++) {
      const d = nextDelivery(s, rng);
      lastSeq = (await append(matchId, d)).seq;
      s = advance(s, d);
    }
    return { inserted: n, lastSeq };
  };
  return {
    run(n) {
      const p = queue.then(() => work(n));
      queue = p.catch(() => {});
      return p;
    },
  };
}

export function startSimulator(matchId: 'demo', tickMs: number, sim: Simulator = createSimulator(matchId)): { stop(): void } {
  let stopped = false;
  let t: NodeJS.Timeout;
  const tick = async () => {
    if (stopped) return;
    try { await sim.run(1); } catch (e) { console.error('sim tick failed', e); }
    if (!stopped) t = setTimeout(tick, tickMs);
  };
  t = setTimeout(tick, tickMs);
  return { stop() { stopped = true; clearTimeout(t); } };
}
