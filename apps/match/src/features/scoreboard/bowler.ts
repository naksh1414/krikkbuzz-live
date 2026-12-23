import type { Ball } from '@krik/shared';

export type Figures = { name: string; balls: number; maidens: number; runs: number; wickets: number; overs: string; econ: string };

/** Byes and leg byes are not the bowler's; wides and no-balls are. */
const charged = (b: Ball) => b.runsBat + (b.extraType === 'bye' || b.extraType === 'legbye' ? 0 : b.extras);

/** Per-bowler figures for one innings, in order of first appearance. A dismissal type is not in the ball data, so every wicket counts. */
export function bowlingFigures(inn: Ball[]): Figures[] {
  const by = new Map<string, Ball[]>();
  for (const b of inn) by.set(b.bowler, [...(by.get(b.bowler) ?? []), b]);
  return [...by].map(([name, mine]) => {
    const balls = mine.filter((b) => b.legal).length;
    const runs = mine.reduce((n, b) => n + charged(b), 0);
    const overs = new Map<number, Ball[]>();
    for (const b of mine) overs.set(b.over, [...(overs.get(b.over) ?? []), b]);
    const maidens = [...overs.values()].filter((o) => o.filter((b) => b.legal).length === 6 && o.every((b) => charged(b) === 0)).length;
    return {
      name, balls, maidens, runs, wickets: mine.filter((b) => b.wicket).length,
      overs: `${Math.floor(balls / 6)}.${balls % 6}`, econ: balls ? ((runs * 6) / balls).toFixed(2) : '0.00',
    };
  });
}

/** Bowler of the latest ball, with that over's balls so far. */
export function currentBowler(inn: Ball[]): { line: Figures; thisOver: Ball[] } | null {
  const last = inn.at(-1);
  if (!last) return null;
  return {
    line: bowlingFigures(inn).find((f) => f.name === last.bowler)!,
    thisOver: inn.filter((b) => b.over === last.over && b.bowler === last.bowler),
  };
}

/** Most wickets, then fewest runs. */
export const bestBowler = (inn: Ball[]): Figures | null =>
  bowlingFigures(inn).sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] ?? null;
