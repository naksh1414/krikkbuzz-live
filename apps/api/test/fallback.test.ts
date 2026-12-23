import { describe, expect, it } from 'vitest';
import { LlmBudget } from '../src/ai/budget.js';
import { FallbackProvider } from '../src/ai/fallback.js';
import { GeminiProvider } from '../src/ai/gemini.js';
import { OpenRouterProvider } from '../src/ai/openrouter.js';
import { createLlm, providerNames, unavailableProvider } from '../src/ai/provider.js';

const req = { system: 's', user: 'u' };
const ok = (v: string, calls?: string[]) => ({ complete: async () => { calls?.push(v); return v; } });
const fail = (status?: number, retryAfterMs?: number, calls?: string[], tag = 'x') => ({
  complete: async () => { calls?.push(tag); throw Object.assign(new Error('llm http'), { status, retryAfterMs }); },
});
let t = 0;
const clock = () => t;

describe('FallbackProvider', () => {
  it('uses first provider that works, moves on after 429 and 5xx', async () => {
    const calls: string[] = [];
    const f = new FallbackProvider([{ name: 'a', provider: fail(429, undefined, calls, 'a') }, { name: 'b', provider: fail(503, undefined, calls, 'b') }, { name: 'c', provider: ok('c', calls) }]);
    expect(await f.complete(req)).toBe('c');
    expect(calls).toEqual(['a', 'b', 'c']);
    expect(f.status().last).toBe('c');
  });
  it('skips an open circuit: 429 honours Retry-After, else 60s; failures 30s', async () => {
    t = 0;
    const calls: string[] = [];
    const f = new FallbackProvider([{ name: 'a', provider: fail(429, 5000, calls, 'a') }, { name: 'b', provider: fail(500, undefined, calls, 'b') }, { name: 'c', provider: ok('c', calls) }], { now: clock });
    await f.complete(req);
    calls.length = 0;
    expect(await f.complete(req)).toBe('c');
    expect(calls).toEqual(['c']);
    expect(f.status().providers.map((p) => 'circuit' in p && p.circuit)).toEqual(['open', 'open', 'closed']);
    t = 5001; // a (5s) reopens, b (30s) not
    await f.complete(req);
    expect(calls.slice(1)).toEqual(['a', 'c']);
    t = 40_000;
    expect((f.status().providers[1] as unknown as { circuit: string }).circuit).toBe('closed');
  });
  it('moves on after a timeout', async () => {
    const hang = { complete: (r: { timeoutMs?: number }) => new Promise<string>((_, rej) => setTimeout(() => rej(new Error('aborted')), r.timeoutMs)) };
    const f = new FallbackProvider([{ name: 'a', provider: hang }, { name: 'b', provider: ok('b') }]);
    expect(await f.complete({ ...req, timeoutMs: 20 })).toBe('b');
  });
  it('stops at the total time cap', async () => {
    const calls: string[] = [];
    const slow = (n: string) => ({ complete: async (r: { timeoutMs?: number }) => { calls.push(`${n}:${r.timeoutMs}`); await new Promise((r2) => setTimeout(r2, 30)); throw new Error('slow'); } });
    const f = new FallbackProvider([{ name: 'a', provider: slow('a') }, { name: 'b', provider: slow('b') }, { name: 'c', provider: slow('c') }], { capMs: 50 });
    await expect(f.complete({ ...req, timeoutMs: 1000 })).rejects.toThrow('slow');
    expect(calls.length).toBe(2); // third never started
    expect(Number(calls[1]!.split(':')[1])).toBeLessThan(50);
  });
  it('skips a provider whose own budget is spent without cooling it down', async () => {
    t = 0;
    const calls: string[] = [];
    const a = new LlmBudget(ok('a', calls), { rpm: 1, rpd: 10, now: clock });
    const f = new FallbackProvider([{ name: 'a', provider: a, budget: a }, { name: 'b', provider: ok('b', calls) }], { now: clock });
    expect(await f.complete({ ...req, priority: 'ask' })).toBe('a');
    expect(await f.complete({ ...req, priority: 'ask' })).toBe('b');
    expect(f.status().providers[0]!).toMatchObject({ circuit: 'closed', budget: { minuteRemaining: 0 } });
    t = 60_001;
    expect(await f.complete({ ...req, priority: 'ask' })).toBe('a');
  });
  it('rejects when every provider fails', async () => {
    const f = new FallbackProvider([{ name: 'a', provider: fail(500) }, { name: 'b', provider: fail(429) }]);
    await expect(f.complete(req)).rejects.toThrow();
  });
  it('status lists unconfigured providers and no secrets', () => {
    const f = new FallbackProvider([{ name: 'a', provider: ok('a') }], { unconfigured: ['gemini'] });
    expect(f.status().providers).toEqual([expect.objectContaining({ name: 'a', configured: true }), { name: 'gemini', configured: false }]);
  });
});

describe('createLlm / LLM_PROVIDER list', () => {
  it('parses comma list, warns once per missing key, no key value in output', () => {
    expect(providerNames({ LLM_PROVIDER: ' groq, gemini ,openrouter' })).toEqual(['groq', 'gemini', 'openrouter']);
    expect(providerNames({})).toEqual(['groq']);
    const warns: string[] = [];
    const llm = createLlm({ LLM_PROVIDER: 'groq,gemini,openrouter', GROQ_API_KEY: 'sekrit-key' }, (m) => warns.push(m)) as FallbackProvider;
    expect(warns).toEqual(['llm: gemini skipped, GEMINI_API_KEY is not set', 'llm: openrouter skipped, OPENROUTER_API_KEY is not set']);
    const s = llm.status();
    expect(s.providers.map((p) => p.name)).toEqual(['groq', 'gemini', 'openrouter']);
    expect(JSON.stringify(s)).not.toContain('sekrit');
  });
  it('no keys: unavailable; unknown name throws', () => {
    expect(createLlm({}, () => {})).toBe(unavailableProvider);
    expect(() => createLlm({ LLM_PROVIDER: 'nope' })).toThrow();
  });
});

const capture = (body: unknown, status = 200) => {
  const cap: { url?: string; init?: RequestInit } = {};
  const fetchFn = (async (url: string, init: RequestInit) => { cap.url = url; cap.init = init; return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;
  return { cap, fetchFn };
};

describe('GeminiProvider', () => {
  it('sends key in header, json mode, parses text', async () => {
    const { cap, fetchFn } = capture({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'hel' }, { text: 'lo' }] } }] });
    const p = new GeminiProvider({ apiKey: 'k1', model: 'm1', fetchFn });
    expect(await p.complete({ system: 's', user: 'u', json: true })).toBe('hello');
    expect(cap.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent');
    expect((cap.init!.headers as Record<string, string>)['x-goog-api-key']).toBe('k1');
    expect(cap.url).not.toContain('k1');
    const body = JSON.parse(String(cap.init!.body));
    expect(body.systemInstruction.parts[0].text).toBe('s');
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'u' }] }]);
    expect(body.generationConfig).toMatchObject({ temperature: 0, responseMimeType: 'application/json' });
  });
  it('rejects blocked and empty candidates', async () => {
    for (const b of [{ candidates: [{ finishReason: 'SAFETY' }] }, { candidates: [] }, {}]) {
      await expect(new GeminiProvider({ apiKey: 'k', fetchFn: capture(b).fetchFn }).complete(req)).rejects.toThrow('llm bad response');
    }
  });
  it('429 carries status for the circuit', async () => {
    await expect(new GeminiProvider({ apiKey: 'k', fetchFn: capture({}, 429).fetchFn }).complete(req)).rejects.toMatchObject({ status: 429 });
  });
});

describe('OpenRouterProvider', () => {
  it('bearer key, app headers, free default model', async () => {
    const { cap, fetchFn } = capture({ choices: [{ message: { content: 'hi' } }] });
    expect(await new OpenRouterProvider({ apiKey: 'k2', fetchFn }).complete({ ...req, json: true })).toBe('hi');
    expect(cap.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const h = cap.init!.headers as Record<string, string>;
    expect(h.authorization).toBe('Bearer k2');
    expect(h['HTTP-Referer']).toBe('krikbuzz-live');
    expect(h['X-Title']).toBe('krikbuzz-live');
    const body = JSON.parse(String(cap.init!.body));
    expect(body.model).toMatch(/:free$/);
    expect(body.response_format).toEqual({ type: 'json_object' });
  });
});
