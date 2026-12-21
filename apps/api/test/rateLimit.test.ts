import { describe, expect, it } from 'vitest';
const { createLimiter } = await import('../src/chat/rateLimit.js');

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
});
