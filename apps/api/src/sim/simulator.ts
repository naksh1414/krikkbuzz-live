import type { Rng } from '../ports.js';
import { appendBall, ballEvents, ballsOfCycle, latestState } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
import { getMatch, type MatchRow } from '../matches/repository.js';
import { advance, initialState, matchResult, nextDelivery, resumeState, type MatchResult, type TeamsOf } from './outcomes.js';
import { archiveCycle, rollMatch } from './lifecycle.js';
import { LEGACY, teamsOf } from './squads.js';

export type MatchEnd = { type: 'match_end'; matchId: string; cycle: number; archivedId: string } & MatchResult;
export interface Simulator { run(n: number): Promise<{ inserted: number; lastSeq: number; ended?: MatchEnd }> }

const squadsOf = (m: MatchRow | null): TeamsOf =>
  m?.teamA && m.teamB ? ((a, b, from) => (c: number) => (c < from ? LEGACY : teamsOf(a, b)))(m.teamA, m.teamB, m.squadFromCycle) : () => LEGACY;

export function createSimulator(
  matchId: string,
  rng: Rng = Math.random,
  append: typeof appendBall = appendBall,
  out?: Broadcaster,
): Simulator {
  let queue: Promise<unknown> = Promise.resolve(); // one batch at a time per match
  // archive once the cycle is decided; idempotent, so a crash between the last ball and here is retried on the next run
  const finish = async (m: MatchRow | null, cycle: number, played: Ball[]): Promise<MatchEnd | undefined> => {
    const r = matchResult(played, m?.teamA ?? 'Team A', m?.teamB ?? 'Team B');
    if (!r) return undefined;
    const { id, fresh } = await archiveCycle(matchId, cycle, r.result);
    const end: MatchEnd = { type: 'match_end', matchId, cycle, ...r, archivedId: id };
    if (fresh) { out?.broadcast(matchId, end); ballEvents.emit('match_end', end); }
    return end;
  };
  const work = async (n: number) => {
    const cur = await latestState(matchId); // re-read every batch: DB is the source of truth
    let m = await getMatch(matchId);
    let cycle = cur?.last.cycle ?? 0;
    let played = cur ? await ballsOfCycle(matchId, cycle) : [];
    let s = resumeState(cur?.last ?? null, cur?.wickets ?? 0, squadsOf(m));
    let lastSeq = cur?.last.seq ?? 0;
    for (let i = 0; i < n; i++) {
      if (await finish(m, cycle, played)) { // next match on this id: new pair first, then its first ball
        await rollMatch(matchId, ++cycle);
        m = await getMatch(matchId);
        s = initialState(cycle, 1, squadsOf(m));
        played = [];
      }
      const d = nextDelivery(s, rng);
      const b = await append(matchId, d);
      played.push(b);
      lastSeq = b.seq;
      s = advance(s, d);
    }
    return { inserted: n, lastSeq, ended: await finish(m, cycle, played) };
  };
  return {
    run(n) {
      const p = queue.then(() => work(n));
      queue = p.catch(() => {});
      return p;
    },
  };
}

// firstMs: phase of the first tick; resultBreakMs: wait after a match ends before the next one starts
export type Breaks = { out?: Broadcaster; overBreakMs?: number; inningsBreakMs?: number; resultBreakMs?: number; firstMs?: number };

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
      const { ended } = await sim.run(1);
      const ms = ended ? o.resultBreakMs ?? 0 : last && (overMs || inningsMs) ? await breakAfter(last) : 0;
      if (ms && last) {
        wait = ms;
        const b: Ball = last;
        o.out?.broadcast(matchId, { type: 'over_break', matchId, cycle: b.cycle, innings: b.innings, over: b.over, until: new Date(Date.now() + ms).toISOString(), durationMs: ms, ...(ended && { reason: 'match_end' }) });
      }
    } catch (e) { console.error('sim tick failed', e); }
    if (!stopped) t = setTimeout(tick, wait);
  };
  t = setTimeout(tick, o.firstMs ?? tickMs);
  return { stop() { stopped = true; clearTimeout(t); ballEvents.off('ball', onBall); } };
}
