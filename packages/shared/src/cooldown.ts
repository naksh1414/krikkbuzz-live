'use client';
import { useEffect, useState } from 'react';

export const secondsLeft = (until: number, now: number): number => Math.max(0, Math.ceil((until - now) / 1000));

/** [seconds left, start(seconds)]; re-renders each second until it reaches 0 */
export function useCountdown(): [number, (sec: number) => void] {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const left = secondsLeft(until, now);
  useEffect(() => {
    if (!left) return;
    const t = setTimeout(() => setNow(Date.now()), Math.min(1000, until - Date.now()));
    return () => clearTimeout(t);
  }, [left, now, until]);
  return [left, (sec) => { const t = Date.now(); setNow(t); setUntil(t + sec * 1000); }];
}
