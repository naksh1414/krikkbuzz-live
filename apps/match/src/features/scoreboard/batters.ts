import type { Ball } from '@krik/shared';

export type Batter = { name: string; runs: number; balls: number };

/** Up to two not-out batters of the innings, most recently seen first, with runs and balls faced. */
export function currentBatters(inn: Ball[]): Batter[] {
  const out = new Set(inn.filter((b) => b.wicket).map((b) => b.batter));
  const names: string[] = [];
  for (let i = inn.length - 1; i >= 0 && names.length < 2; i--) {
    const n = inn[i]!.batter;
    if (!out.has(n) && !names.includes(n)) names.push(n);
  }
  return names.map((name) => {
    const mine = inn.filter((b) => b.batter === name);
    return { name, runs: mine.reduce((n, b) => n + b.runsBat, 0), balls: mine.filter((b) => b.extraType !== 'wide').length };
  });
}
