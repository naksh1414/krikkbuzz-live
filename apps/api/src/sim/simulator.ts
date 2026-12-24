import type { Rng } from '../ports.js';
import { appendBall, ballEvents, latestState } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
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

export type Breaks = { out?: Broadcaster; overBreakMs?: number; inningsBreakMs?: number; firstMs?: number }; // firstMs: phase of the first tick

// shortcut: a restart never waits out a break (balls carry no timestamp); add created_at to resume mid-break
export function startSimulator(matchId: string, tickMs: number, sim: Simulator = createSimulator(matchId), o: Breaks = {}): { stop(): void } {
  const overMs = o.overBreakMs ?? 0, inningsMs = o.inningsBreakMs ?? overMs;
  let stopped = false;
  let last: Ball | null = null;
  const onBall = (b: Ball) => { if (b.matchId === matchId) last = b; };
  ballEvents.on('ball', onBall);
  let t: NodeJS.Timeout;
  const breakAfter = async (b: Ball): Promise<number> => {
    if (!b.legal || b.ballInOver !== 6) {
      if (!b.wicket || !inningsMs || (await latestState(matchId))!.wickets < 10) return 0;
      return inningsMs; // tenth wicket ends the innings mid-over
    }
    return b.over === 19 ? inningsMs : overMs;
  };
  const tick = async () => {
    if (stopped) return;
    let wait = tickMs;
    try {
      last = null;
      await sim.run(1);
      const ms = last && (overMs || inningsMs) ? await breakAfter(last) : 0;
      if (ms) {
        wait = ms;
        const b: Ball = last!;
        o.out?.broadcast(matchId, { type: 'over_break', matchId, cycle: b.cycle, innings: b.innings, over: b.over, until: new Date(Date.now() + ms).toISOString(), durationMs: ms });
      }
    } catch (e) { console.error('sim tick failed', e); }
    if (!stopped) t = setTimeout(tick, wait);
  };
  t = setTimeout(tick, o.firstMs ?? tickMs);
  return { stop() { stopped = true; clearTimeout(t); ballEvents.off('ball', onBall); } };
}
