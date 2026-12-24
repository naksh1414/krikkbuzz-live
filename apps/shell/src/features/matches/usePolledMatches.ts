import { useCallback, useEffect, useRef, useState } from 'react';
import { getMatches, type MatchSummary } from '@krik/shared';
import { changedScores, nextDelay } from './poll';

/** Matches list kept fresh: polls while the tab is visible, backs off on errors, keeps the last good data. */
export function usePolledMatches() {
  const [data, setData] = useState<MatchSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false); // a refresh failed but older data is on screen
  const [flash, setFlash] = useState<ReadonlySet<string>>(new Set());
  const tickRef = useRef<() => void>(() => {});

  useEffect(() => {
    let dead = false, busy = false, failures = 0, timer: ReturnType<typeof setTimeout> | undefined;
    let ctl: AbortController | undefined, last: MatchSummary[] | null = null, flashTimer: ReturnType<typeof setTimeout> | undefined;
    const hidden = () => document.visibilityState === 'hidden';
    const schedule = () => {
      clearTimeout(timer);
      if (!dead && !hidden()) timer = setTimeout(tick, nextDelay(last, failures));
    };
    async function tick() {
      clearTimeout(timer);
      if (dead || hidden()) return;
      if (busy) return schedule(); // never overlap requests
      busy = true; ctl = new AbortController();
      try {
        const next = await getMatches(ctl.signal);
        if (dead) return;
        const ids = changedScores(last, next);
        last = next; failures = 0;
        setData(next); setError(null); setStale(false);
        if (ids.length) {
          setFlash(new Set(ids)); clearTimeout(flashTimer);
          flashTimer = setTimeout(() => setFlash(new Set()), 600);
        }
      } catch (e) {
        if (dead) return;
        failures++;
        if (last) setStale(true); else setError(e instanceof Error ? e.message : 'Failed');
      } finally { busy = false; if (!dead) schedule(); }
    }
    tickRef.current = () => { failures = 0; tick(); };
    const wake = () => { if (!hidden()) tick(); else clearTimeout(timer); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    tick();
    return () => {
      dead = true; clearTimeout(timer); clearTimeout(flashTimer); ctl?.abort();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
    };
  }, []);

  const retry = useCallback(() => tickRef.current(), []);
  return { data, error, stale, flash, loading: !data && !error, retry };
}
