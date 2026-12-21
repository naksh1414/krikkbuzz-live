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
