import { OpenAICompatProvider } from './openaiCompat.js';

type Opts = { apiKey: string; model?: string; fetchFn?: typeof fetch };

// free model ids change often: verify the default against the current OpenRouter model list
export const OPENROUTER_DEFAULT_MODEL = 'meta-llama/llama-3.3-70b-instruct:free';

export class OpenRouterProvider extends OpenAICompatProvider {
  constructor(o: Opts) {
    super({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: o.apiKey,
      model: o.model ?? OPENROUTER_DEFAULT_MODEL,
      fetchFn: o.fetchFn,
      headers: { 'HTTP-Referer': 'krikbuzz-live', 'X-Title': 'krikbuzz-live' },
    });
  }
}
