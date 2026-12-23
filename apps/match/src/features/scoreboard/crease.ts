import type { Ball } from '@krik/shared';

export type Bat = { name: string | null; onStrike: boolean; runs: number; balls: number; fours: number; sixes: number; sr: string };

const bat = (inn: Ball[], name: string | null, onStrike: boolean): Bat => {
  const mine = name ? inn.filter((b) => b.batter === name) : [];
  const faced = mine.filter((b) => b.extraType !== 'wide').length; // a no-ball is faced, a wide is not
  const runs = mine.reduce((n, b) => n + b.runsBat, 0);
  return {
    name, onStrike, runs, balls: faced, fours: mine.filter((b) => b.runsBat === 4).length, sixes: mine.filter((b) => b.runsBat === 6).length,
    sr: faced ? ((runs * 100) / faced).toFixed(1) : '0.0',
  };
};

/** The pair at the crease as of the last delivery, striker first. name null = a new batter yet to face. */
export function atCrease(inn: Ball[]): Bat[] {
  const last = inn.at(-1);
  if (!last) return [];
  const other = last.nonStriker ?? null;
  const overEnd = last.legal && inn.filter((b) => b.over === last.over && b.legal).length === 6;
  const ran = last.runsBat + (last.extraType === 'bye' || last.extraType === 'legbye' ? last.extras : 0);
  const swap = !last.wicket && last.legal ? overEnd !== (ran % 2 === 1) : last.wicket && overEnd;
  if (last.wicket) return other ? [bat(inn, null, !swap), bat(inn, other, swap)] : [bat(inn, null, true)];
  if (!other) return [bat(inn, last.batter, true)];
  return [bat(inn, last.batter, !swap), bat(inn, other, swap)];
}
