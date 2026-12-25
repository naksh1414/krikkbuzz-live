import { recordRateHeaders } from './metrics.js';
import type { LLMProvider } from './provider.js';

type Req = Parameters<LLMProvider['complete']>[0];

/** POST json with an abort timer; non-2xx throws an error carrying status/retryAfterMs (what the budget and fallback read). */
export async function postJson(fetchFn: typeof fetch | undefined, url: string, headers: Record<string, string>, body: unknown, timeoutMs = 4000): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await (fetchFn ?? fetch)(url, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    recordRateHeaders(url, res.headers);
    if (!res.ok) {
      const ra = Number(res.headers?.get('retry-after'));
      throw Object.assign(new Error(`llm http ${res.status}`), { status: res.status, retryAfterMs: ra > 0 ? ra * 1000 : undefined });
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export type CompatOpts = { url: string; apiKey: string; model: string; headers?: Record<string, string>; extraBody?: object; fetchFn?: typeof fetch };

export class OpenAICompatProvider implements LLMProvider {
  constructor(private o: CompatOpts) {}

  async complete(req: Req): Promise<string> {
    const data = (await postJson(this.o.fetchFn, this.o.url, { authorization: `Bearer ${this.o.apiKey}`, ...this.o.headers }, {
      model: this.o.model,
      temperature: 0,
      ...this.o.extraBody,
      messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }],
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    }, req.timeoutMs)) as { choices?: { message?: { content?: unknown } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('llm bad response');
    return content;
  }
}
