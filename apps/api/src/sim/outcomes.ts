import type { Rng } from '../ports.js';
import type { Ball } from '../matches/types.js';
import { LEGACY, type Teams } from './squads.js';

export type BallDraft = Omit<Ball, 'seq' | 'matchId' | 'commentary'>;
export type TeamsOf = (cycle: number) => Teams; // demo switches from legacy names to squads at a cycle boundary
export type SimState = {
  cycle: number; innings: 1 | 2; over: number; legalInOver: number; wickets: number;
  batters: string[]; bowlers: string[]; bowler: string; teamsOf: TeamsOf;
  striker: string; nonStriker: string; next: number; // next: index in batters of the next man in
};

const OVERS = 20;
const legacyOnly: TeamsOf = () => LEGACY;
const sides = (t: Teams, i: 1 | 2) => (i === 1 ? { bat: t.a, field: t.b } : { bat: t.b, field: t.a });

// 5 bowlers rotating one over each: 4 overs apiece in 20, never two in a row
export function initialState(cycle: number, innings: 1 | 2, teamsOf: TeamsOf = legacyOnly): SimState {
  const { bat, field } = sides(teamsOf(cycle), innings);
  return { cycle, innings, over: 0, legalInOver: 0, wickets: 0, batters: bat.batters, bowlers: field.bowlers, bowler: field.bowlers[0]!, teamsOf, striker: bat.batters[0]!, nonStriker: bat.batters[1]!, next: 2 };
}

// cumulative weights: dot 35, 1 30, 2 8, 4 12, 6 5, wide 4, noball 2, wicket 4
const TABLE: [number, Partial<BallDraft>][] = [
  [0.35, {}], [0.65, { runsBat: 1 }], [0.73, { runsBat: 2 }], [0.85, { runsBat: 4 }], [0.9, { runsBat: 6 }],
  [0.94, { legal: false, extras: 1, extraType: 'wide' }], [0.96, { legal: false, extras: 1, extraType: 'noball' }],
  [1, { wicket: true }],
];

export function nextDelivery(s: SimState, rng: Rng): BallDraft {
  const r = rng();
  const pick = (TABLE.find(([c]) => r < c) ?? TABLE[TABLE.length - 1]!)[1];
  const legal = pick.legal ?? true;
  return {
    cycle: s.cycle, innings: s.innings, over: s.over,
    ballInOver: s.legalInOver + (legal ? 1 : 0), // illegal ball repeats the count
    legal, runsBat: pick.runsBat ?? 0, extras: pick.extras ?? 0, extraType: pick.extraType ?? null,
    wicket: pick.wicket ?? false, batter: s.striker, nonStriker: s.nonStriker, bowler: s.bowler,
  };
}

export function advance(s: SimState, b: BallDraft): SimState {
  const wickets = s.wickets + (b.wicket ? 1 : 0);
  let { over, legalInOver } = s;
  if (b.legal) legalInOver++;
  if (legalInOver === 6) { over++; legalInOver = 0; }
  let { striker, nonStriker, next } = s;
  if (b.wicket) { striker = s.batters[Math.min(next++, 10)]!; } // shortcut: dismissed man is always the striker, no run-outs or crossed ends
  else if ((b.runsBat + b.extras - (b.extraType === 'wide' || b.extraType === 'noball' ? 1 : 0)) % 2) [striker, nonStriker] = [nonStriker, striker];
  if (legalInOver === 0 && b.legal) [striker, nonStriker] = [nonStriker, striker]; // over just ended
  if (over >= OVERS || wickets >= 10) {
    return s.innings === 1 ? initialState(s.cycle, 2, s.teamsOf) : initialState(s.cycle + 1, 1, s.teamsOf);
  }
  return { ...s, over, legalInOver, wickets, striker, nonStriker, next, bowler: s.bowlers[over % 5]! };
}

type Played = Pick<BallDraft, 'innings' | 'legal' | 'runsBat' | 'extras' | 'wicket'>;
export type MatchResult = { result: string; winner: 'a' | 'b' | null };
const tally = (bs: Played[], i: 1 | 2) => {
  const inn = bs.filter((b) => b.innings === i);
  const legal = inn.filter((b) => b.legal).length, wickets = inn.filter((b) => b.wicket).length;
  return { runs: inn.reduce((n, b) => n + b.runsBat + b.extras, 0), wickets, legal, done: wickets >= 10 || legal >= OVERS * 6 };
};

export const inningsDone = (cycleBalls: Played[], i: 1 | 2): boolean => tally(cycleBalls, i).done;

// balls of one cycle; null while the match is still on. Team a bats first.
export function matchResult(cycleBalls: Played[], teamA: string, teamB: string): MatchResult | null {
  const [one, two] = [tally(cycleBalls, 1), tally(cycleBalls, 2)];
  if (two.runs > one.runs) return { result: `${teamB} won by ${10 - two.wickets} wickets (${OVERS * 6 - two.legal} balls left)`, winner: 'b' };
  if (!one.done || !two.done) return null;
  return two.runs === one.runs ? { result: 'Match tied', winner: null } : { result: `${teamA} won by ${one.runs - two.runs} runs`, winner: 'a' };
}

// state to continue from after `last` (null = fresh); wickets = wickets in last.innings including last
export function resumeState(last: BallDraft | null, wickets: number, teamsOf: TeamsOf = legacyOnly): SimState {
  if (!last) return initialState(0, 1, teamsOf);
  const init = initialState(last.cycle, last.innings, teamsOf);
  const before: SimState = {
    ...init, over: last.over, legalInOver: last.ballInOver - (last.legal ? 1 : 0), wickets: wickets - (last.wicket ? 1 : 0),
    bowler: last.bowler, striker: last.batter, next: wickets - (last.wicket ? 1 : 0) + 2,
    nonStriker: last.nonStriker ?? init.batters.find((p) => p !== last.batter)!, // old rows without a partner
  };
  return advance(before, last);
}

// non-striker per ball of one innings, from the striker alone: the pair only changes when a wicket falls.
// null once a striker is not in the pair (cannot infer).
export function inferNonStrikers(order: string[], strikers: string[], wickets: boolean[]): (string | null)[] {
  let pair = [order[0]!, order[1]!];
  let next = 2;
  let lost = false;
  return strikers.map((st, i) => {
    const at = pair.indexOf(st);
    if (lost || at < 0) { lost = true; return null; }
    const non = pair[1 - at]!;
    if (wickets[i]) pair = [order[Math.min(next++, 10)]!, non];
    return non;
  });
}
