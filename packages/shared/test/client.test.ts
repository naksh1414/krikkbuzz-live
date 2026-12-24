import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, isPending, newKey, request, sendChat } from '../src/api';
import { secondsLeft } from '../src/cooldown';

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('api client', () => {
  it('newKey fits the server pattern and is unique per action', () => {
    const a = newKey(), b = newKey();
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(a).not.toBe(b);
    vi.stubGlobal('crypto', undefined);
    expect(newKey()).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });
  it('retries an in-progress 409 and a network error with the same key; new action gets a new key', async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const replies = [() => { throw new TypeError('offline'); }, () => reply(409, { error: 'request in progress' }, { 'Retry-After': '1' }), () => reply(201, { ok: 1 })];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, i: RequestInit) => { seen.push((i.headers as Record<string, string>)['Idempotency-Key']!); return replies[seen.length - 1]!(); }));
    const p = sendChat('demo', 'hi');
    await vi.runAllTimersAsync();
    expect(await p).toEqual({ ok: 1 });
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(1);
    replies.push(() => reply(201, {}));
    await sendChat('demo', 'again');
    expect(seen[3]).not.toBe(seen[0]);
  });
  it('unkeyed requests are not retried; 429 surfaces retryAfterSec', async () => {
    const f = vi.fn(async () => reply(429, { error: 'slow down', retryAfterSec: 7 }));
    vi.stubGlobal('fetch', f);
    const e = (await request('/x', { body: {} }).catch((x) => x)) as ApiError;
    expect(e).toBeInstanceOf(ApiError);
    expect(e.retryAfterSec).toBe(7);
    expect(f).toHaveBeenCalledTimes(1);
    expect(isPending(new ApiError(409, 'request in progress'))).toBe(true);
    expect(isPending(new ApiError(409, 'already predicted'))).toBe(false);
  });
  it('secondsLeft rounds up and stops at 0', () => {
    expect(secondsLeft(5000, 0)).toBe(5);
    expect(secondsLeft(5000, 4001)).toBe(1);
    expect(secondsLeft(5000, 6000)).toBe(0);
  });
});
