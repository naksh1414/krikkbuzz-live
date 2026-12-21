import type { Priority } from './budget.js';
import { GroqProvider } from './groq.js';

export interface LLMProvider {
  complete(o: { system: string; user: string; json?: boolean; timeoutMs?: number; priority?: Priority }): Promise<string>;
}

// used when no key is configured: every caller takes its fallback path, no network
export const unavailableProvider: LLMProvider = {
  complete: () => Promise.reject(new Error('llm not configured')),
};

export function createProvider(env: Record<string, string | undefined>): LLMProvider {
  const name = env.LLM_PROVIDER ?? 'groq';
  if (name !== 'groq') throw new Error(`unknown LLM_PROVIDER ${name}`);
  return env.GROQ_API_KEY ? new GroqProvider({ apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL }) : unavailableProvider;
}
