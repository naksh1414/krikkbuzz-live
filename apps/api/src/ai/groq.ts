import type { LLMProvider } from './provider.js';

type Opts = { apiKey: string; model?: string; fetchFn?: typeof fetch };

export class GroqProvider implements LLMProvider {
  constructor(private o: Opts) {}

  async complete(req: Parameters<LLMProvider['complete']>[0]): Promise<string> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), req.timeoutMs ?? 4000);
    try {
      const res = await (this.o.fetchFn ?? fetch)('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: ctl.signal,
        headers: { authorization: `Bearer ${this.o.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.o.model ?? 'openai/gpt-oss-20b',
          temperature: 0,
          // reasoning models spend seconds thinking by default, longer than our timeouts
          ...((this.o.model ?? 'openai/gpt-oss-20b').startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
          messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }],
          ...(req.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
      if (!res.ok) {
        const ra = Number(res.headers?.get('retry-after'));
        throw Object.assign(new Error(`llm http ${res.status}`), { status: res.status, retryAfterMs: ra > 0 ? ra * 1000 : undefined });
      }
      const content = ((await res.json()) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new Error('llm bad response');
      return content;
    } finally {
      clearTimeout(timer);
    }
  }
}
