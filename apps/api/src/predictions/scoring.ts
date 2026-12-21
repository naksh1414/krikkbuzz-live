export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];

export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

export function points(predicted: Bucket, actual: Bucket): 0 | 3 | 10 {
  const d = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}
