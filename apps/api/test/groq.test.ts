import { describe, expect, it } from 'vitest';
const { GroqProvider } = await import('../src/ai/groq.js');
const { createProvider } = await import('../src/ai/provider.js');

const okFetch = (capture: { url?: string; init?: RequestInit }) =>
  (async (url: string, init: RequestInit) => {
    capture.url = url; capture.init = init;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'hello' } }] }), { status: 200 });
  }) as unknown as typeof fetch;

describe('GroqProvider', () => {
  it('sends bearer key and parses content', async () => {
    const cap: { url?: string; init?: RequestInit } = {};
    const p = new GroqProvider({ apiKey: 'k1', model: 'm1', fetchFn: okFetch(cap) });
    expect(await p.complete({ system: 's', user: 'u', json: true })).toBe('hello');
    expect(cap.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((cap.init!.headers as Record<string, string>).authorization).toBe('Bearer k1');
    const body = JSON.parse(String(cap.init!.body));
    expect(body).toMatchObject({ model: 'm1', temperature: 0, response_format: { type: 'json_object' } });
    expect(body.messages).toEqual([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }]);
  });
  it('rejects on timeout', async () => {
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted'))))) as unknown as typeof fetch;
    const p = new GroqProvider({ apiKey: 'k', fetchFn: hang });
    await expect(p.complete({ system: 's', user: 'u', timeoutMs: 30 })).rejects.toThrow();
  });
  it('rejects on non-2xx and malformed body', async () => {
    const bad = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
    await expect(new GroqProvider({ apiKey: 'k', fetchFn: bad }).complete({ system: 's', user: 'u' })).rejects.toThrow();
    const odd = (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch;
    await expect(new GroqProvider({ apiKey: 'k', fetchFn: odd }).complete({ system: 's', user: 'u' })).rejects.toThrow();
  });
});

describe('createProvider', () => {
  it('groq by default, throws on unknown', () => {
    expect(createProvider({ GROQ_API_KEY: 'x' })).toBeInstanceOf(GroqProvider);
    expect(() => createProvider({ LLM_PROVIDER: 'nope' })).toThrow();
  });
  it('no key: provider that always rejects, no network', async () => {
    await expect(createProvider({}).complete({ system: 's', user: 'u' })).rejects.toThrow();
  });
});
