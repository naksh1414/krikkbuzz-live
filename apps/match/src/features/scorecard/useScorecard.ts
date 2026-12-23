'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getScorecard, type FullScorecard } from '@krik/shared';

const GAP = 5000;

/** Loads the full scorecard. While `live`, refetches when the ball count moves, at most once per GAP and only while the page is visible. Old data stays on screen meanwhile. */
export function useScorecard(id: string, live: boolean, balls: number) {
  const [s, setS] = useState<{ data: FullScorecard | null; error: string | null }>({ data: null, error: null });
  const at = useRef({ time: 0, balls: -1 });
  const nBalls = useRef(balls);
  nBalls.current = balls;
  const load = useCallback(() => {
    at.current = { time: Date.now(), balls: nBalls.current };
    getScorecard(id).then(
      (data) => setS({ data, error: null }),
      (e: unknown) => setS((p) => ({ ...p, error: e instanceof Error ? e.message : 'Failed' })),
    );
  }, [id]);
  useEffect(() => { setS({ data: null, error: null }); load(); }, [load]);
  useEffect(() => {
    if (!live) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(t);
      if (document.visibilityState !== 'visible' || at.current.balls === nBalls.current) return;
      t = setTimeout(load, Math.max(0, at.current.time + GAP - Date.now()));
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', check); };
  }, [live, balls, load]);
  return { ...s, retry: load };
}
