import { useCallback, useEffect, useState } from 'react';
import type { Ball, Bucket, Prediction } from '@krik/shared';

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');

/** Points once the over is complete (6 legal balls), else null. Mirrors the server scoring. */
export function result(p: Prediction, balls: Ball[]): 0 | 3 | 10 | null {
  const last = balls.at(-1);
  if (!last) return null;
  const o = balls.filter((b) => b.cycle === (p.cycle ?? last.cycle) && b.innings === p.innings && b.over === p.over);
  if (o.filter((b) => b.legal).length < 6) return null;
  const d = Math.abs(BUCKETS.indexOf(p.bucket) - BUCKETS.indexOf(bucketOf(o.reduce((n, b) => n + b.runsBat + b.extras, 0))));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}

/** The user's predictions made on this device, newest first. The API has no per-user history endpoint. */
export function useHistory(matchId: string, userId: number | undefined): [Prediction[], (p: Prediction) => void] {
  const key = `krik_preds_${matchId}_${userId}`;
  const [list, setList] = useState<Prediction[]>([]);
  useEffect(() => {
    try { setList(userId === undefined ? [] : (JSON.parse(localStorage.getItem(key) ?? '[]') as Prediction[])); } catch { setList([]); }
  }, [key, userId]);
  const add = useCallback((p: Prediction) => {
    setList((l) => {
      const next = [p, ...l.filter((x) => !(x.cycle === p.cycle && x.innings === p.innings && x.over === p.over))].slice(0, 20);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
  }, [key]);
  return [list, add];
}
