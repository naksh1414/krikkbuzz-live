import { inningsDone, matchResult } from '../sim/outcomes.js';

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

export function points(predicted: Bucket, actual: Bucket): 0 | 3 | 10 {
  const d = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}

type At = { cycle: number; innings: number; over: number; legal: boolean; runsBat: number; extras: number; wicket: boolean };

// cycle a prediction belongs to, from the balls of the latest cycle; null = that over already started (or never will)
export function targetCycle(cycleBalls: At[], innings: 1 | 2, over: number): number | null {
  const last = cycleBalls.at(-1);
  if (!last) return 0;
  const bs = cycleBalls as Parameters<typeof matchResult>[0];
  if (matchResult(bs, '', '')) return last.cycle + 1; // result pause: the next match has not started
  if (innings === 1 && over === 0 && last.innings === 2) return last.cycle + 1; // next match's first over, open during the chase
  if (innings === 1 && inningsDone(bs, 1)) return null;
  return innings > last.innings || (innings === last.innings && over > last.over) ? last.cycle : null;
}
