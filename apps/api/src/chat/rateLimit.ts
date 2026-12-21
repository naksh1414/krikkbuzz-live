export interface Limiter { allow(key: string): boolean }

// sliding window log; only accepted hits are recorded, so spamming while blocked does not extend the block
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now): Limiter {
  const hits = new Map<string, number[]>();
  return {
    allow(key) {
      const t = now();
      const live = (hits.get(key) ?? []).filter((h) => t - h < windowMs);
      if (live.length >= max) { hits.set(key, live); return false; }
      live.push(t);
      hits.set(key, live);
      // shortcut: full sweep only when the map gets big; swap for a TTL cache if keys explode
      if (hits.size > 10_000) for (const [k, v] of hits) if (!v.some((h) => t - h < windowMs)) hits.delete(k);
      return true;
    },
  };
}
