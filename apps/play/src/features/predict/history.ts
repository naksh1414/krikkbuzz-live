import { useCallback, useEffect, useState } from 'react';
import type { Prediction } from '@krik/shared';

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
