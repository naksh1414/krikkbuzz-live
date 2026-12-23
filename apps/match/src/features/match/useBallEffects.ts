'use client';
import { useEffect, useRef, useState, type AnimationEvent } from 'react';
import type { Ball } from '@krik/shared';
import { FX, fxFor, type FxEvent } from './fx';

/** Plays six/four/wicket effects on the element behind `ref` for live balls only. `ready` marks the first load as the baseline. */
export function useBallEffects(balls: Ball[], ready: boolean) {
  const ref = useRef<HTMLElement>(null);
  const prev = useRef<number | null>(null);
  const [event, setEvent] = useState<(FxEvent & { n: number }) | null>(null);
  useEffect(() => {
    if (!ready) return;
    const ev = fxFor(prev.current, balls);
    prev.current = balls.at(-1)?.seq ?? 0;
    if (!ev) return;
    const el = ref.current;
    if (el) { el.classList.remove(...FX); void el.offsetWidth; el.classList.add(ev.fx); }
    setEvent((p) => ({ ...ev, n: (p?.n ?? 0) + 1 }));
  }, [balls, ready]);
  const onAnimationEnd = (e: AnimationEvent<HTMLElement>) => {
    if (e.animationName.endsWith('-word')) e.currentTarget.classList.remove(...FX);
  };
  return { ref, onAnimationEnd, event };
}
