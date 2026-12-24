import { describe, expect, it } from 'vitest';
const { createLimiter, limit } = await import('../src/chat/rateLimit.js');

describe('limiter', () => {
  it('5 allowed, 6th rejected, allowed again after window; per-key', () => {
    let t = 1000;
    const l = createLimiter(5, 10_000, () => t);
    for (let i = 0; i < 5; i++) expect(l.allow('a')).toBe(true);
    expect(l.allow('a')).toBe(false);
    expect(l.allow('b')).toBe(true);
    t += 10_001;
    expect(l.allow('a')).toBe(true);
  });
  it('is sliding, not fixed: oldest hit expires first', () => {
    let t = 0;
    const l = createLimiter(2, 10_000, () => t);
    l.allow('a'); t = 6000; l.allow('a');
    expect(l.allow('a')).toBe(false);
    t = 10_001; // first expired, second not
    expect(l.allow('a')).toBe(true);
    expect(l.allow('a')).toBe(false);
  });
  it('rejected attempts do not extend the block', () => {
    let t = 0;
    const l = createLimiter(1, 1000, () => t);
    l.allow('a');
    for (t = 100; t < 900; t += 100) l.allow('a');
    t = 1001;
    expect(l.allow('a')).toBe(true);
  });
  it('retryAfterSec counts down to the oldest hit leaving the window', () => {
    let t = 0;
    const l = createLimiter(2, 10_000, () => t);
    expect(l.retryAfterSec!('a')).toBe(0);
    l.allow('a'); t = 4000; l.allow('a');
    t = 5000;
    expect(l.retryAfterSec!('a')).toBe(5);
    t = 9999;
    expect(l.retryAfterSec!('a')).toBe(1);
  });
  it('limit middleware: keyed per caller, 429 error carries retryAfterSec', () => {
    const mw = limit(createLimiter(1, 60_000, () => 0), (q) => `ip:${q.ip}`);
    const run = (ip: string) => { let out: unknown = 'none'; mw({ ip } as never, {} as never, (e?: unknown) => { out = e; }); return out; };
    expect(run('1.1.1.1')).toBeUndefined();
    expect(run('2.2.2.2')).toBeUndefined();
    expect(run('1.1.1.1')).toMatchObject({ status: 429, body: { error: 'slow down', retryAfterSec: 60 } });
  });
});
