import { OpenAICompatProvider } from './openaiCompat.js';

type Opts = { apiKey: string; model?: string; fetchFn?: typeof fetch };

export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-20b';

export class GroqProvider extends OpenAICompatProvider {
  constructor(o: Opts) {
    const model = o.model ?? GROQ_DEFAULT_MODEL;
    super({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: o.apiKey,
      model,
      fetchFn: o.fetchFn,
      // reasoning models spend seconds thinking by default, longer than our timeouts
      extraBody: model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {},
    });
  }
}
