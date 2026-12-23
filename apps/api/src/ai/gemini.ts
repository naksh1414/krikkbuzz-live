import { postJson } from './openaiCompat.js';
import type { LLMProvider } from './provider.js';

type Opts = { apiKey: string; model?: string; fetchFn?: typeof fetch };

// model names change: check this default against the current Gemini API docs
export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export class GeminiProvider implements LLMProvider {
  constructor(private o: Opts) {}

  async complete(req: Parameters<LLMProvider['complete']>[0]): Promise<string> {
    const model = this.o.model ?? GEMINI_DEFAULT_MODEL;
    const data = (await postJson(
      this.o.fetchFn,
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { 'x-goog-api-key': this.o.apiKey },
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.user }] }],
        generationConfig: {
          temperature: 0,
          // 2.5 flash thinks by default, longer than our timeouts
          ...(model.startsWith('gemini-2.5-flash') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          ...(req.json ? { responseMimeType: 'application/json' } : {}),
        },
      },
      req.timeoutMs,
    )) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[] };
    const c = data.candidates?.[0];
    const text = c?.content?.parts?.map((p) => p.text ?? '').join('');
    // blocked (SAFETY etc.) or empty candidates have no usable text
    if (!text || c?.finishReason === 'SAFETY') throw new Error('llm bad response');
    return text;
  }
}
