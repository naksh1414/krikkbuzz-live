import type { Request, RequestHandler } from 'express';
import { HttpError } from '../errors.js';

export interface Limiter { allow(key: string): boolean; retryAfterSec?(key: string): number }

// sliding window log; only accepted hits are recorded, so spamming while blocked does not extend the block
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now): Limiter {
  const hits = new Map<string, number[]>();
  const live = (key: string, t: number) => (hits.get(key) ?? []).filter((h) => t - h < windowMs);
  return {
    allow(key) {
      const t = now();
      const l = live(key, t);
      if (l.length >= max) { hits.set(key, l); return false; }
      l.push(t);
      hits.set(key, l);
      // shortcut: full sweep only when the map gets big; swap for a TTL cache if keys explode
      if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((h) => t - h < windowMs)) hits.delete(k);
      return true;
    },
    retryAfterSec(key) {
      const t = now();
      const l = live(key, t);
      return l.length < max ? 0 : Math.max(1, Math.ceil((l[l.length - max]! + windowMs - t) / 1000));
    },
  };
}

/** throws 429 with retryAfterSec (the error handler adds Retry-After) */
export function check(l: Limiter, key: string, error = 'slow down'): void {
  if (!l.allow(key)) throw new HttpError(429, { error, retryAfterSec: l.retryAfterSec?.(key) || 1 });
}

export const limit = (l: Limiter, key: (q: Request) => string, error?: string): RequestHandler => (q, _r, next) => {
  try { check(l, key(q), error); next(); } catch (e) { next(e); }
};
