import type { Ball } from './types';

export type Card = { runs: number; wickets: number; legalBalls: number; overs: string; runRate: number; innings: 1 | 2; cycle: number };

/** Scorecard of the innings the latest ball belongs to. Mirrors the server rules. */
export function currentScorecard(balls: Ball[]): Card | null {
  const last = balls.at(-1);
  if (!last) return null;
  const inn = balls.filter((b) => b.cycle === last.cycle && b.innings === last.innings);
  const runs = inn.reduce((n, b) => n + b.runsBat + b.extras, 0);
  const wickets = inn.filter((b) => b.wicket).length;
  const legalBalls = inn.filter((b) => b.legal).length;
  const runRate = legalBalls ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0;
  return { runs, wickets, legalBalls, overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`, runRate, innings: last.innings, cycle: last.cycle };
}

/** Union by seq, sorted. */
export function mergeBalls(a: Ball[], b: Ball[]): Ball[] {
  const m = new Map<number, Ball>();
  for (const x of [...a, ...b]) m.set(x.seq, x);
  return [...m.values()].sort((x, y) => x.seq - y.seq);
}

/** Runs of one innings of the latest cycle, and whether it is over (all out or 20 overs). */
export function inningsTally(balls: Ball[], innings: 1 | 2): { runs: number; done: boolean } {
  const last = balls.at(-1);
  const inn = last ? balls.filter((b) => b.cycle === last.cycle && b.innings === innings) : [];
  return { runs: inn.reduce((n, b) => n + b.runsBat + b.extras, 0), done: inn.filter((b) => b.wicket).length >= 10 || inn.filter((b) => b.legal).length >= 120 };
}

/** The latest cycle's match is decided: target passed, or both innings over. Mirrors the server rules. */
export function matchOver(balls: Ball[]): boolean {
  const [one, two] = [inningsTally(balls, 1), inningsTally(balls, 2)];
  return balls.length > 0 && (two.runs > one.runs || (one.done && two.done));
}

export type Target = { cycle: number; innings: 1 | 2; over: number; note: string | null };

/** The next over that can be predicted, rolling over into the 2nd innings and then the next match. Never past over 20. */
export function nextTarget(balls: Ball[]): Target | null {
  const last = balls.at(-1);
  if (!last) return null;
  const second: Target = { cycle: last.cycle, innings: 2, over: 0, note: '2nd innings starts after the break' };
  const next: Target = { cycle: last.cycle + 1, innings: 1, over: 0, note: 'Next match, starts after this one' };
  if (matchOver(balls)) return next;
  if (last.innings === 1 && inningsTally(balls, 1).done) return second;
  if (last.over < 19) return { cycle: last.cycle, innings: last.innings, over: last.over + 1, note: null };
  return last.innings === 1 ? second : next;
}
