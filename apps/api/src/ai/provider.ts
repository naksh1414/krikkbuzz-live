import { LlmBudget, type Priority } from './budget.js';
import { FallbackProvider, type Entry } from './fallback.js';
import { GeminiProvider } from './gemini.js';
import { GroqProvider } from './groq.js';
import { OpenRouterProvider } from './openrouter.js';

export interface LLMProvider {
  complete(o: { system: string; user: string; json?: boolean; timeoutMs?: number; priority?: Priority }): Promise<string>;
}

// used when no key is configured: every caller takes its fallback path, no network
export const unavailableProvider: LLMProvider = {
  complete: () => Promise.reject(new Error('llm not configured')),
};

type Env = Record<string, string | undefined>;
// conservative per-provider free-tier budgets: [requests/min, requests/day]
const KINDS: Record<string, { key: string; prefix: string; rpm: number; rpd: number; make(k: string, env: Env): LLMProvider }> = {
  groq: { key: 'GROQ_API_KEY', prefix: 'GROQ', rpm: 8, rpd: 90, make: (apiKey, e) => new GroqProvider({ apiKey, model: e.GROQ_MODEL }) },
  gemini: { key: 'GEMINI_API_KEY', prefix: 'GEMINI', rpm: 8, rpd: 200, make: (apiKey, e) => new GeminiProvider({ apiKey, model: e.GEMINI_MODEL }) },
  openrouter: { key: 'OPENROUTER_API_KEY', prefix: 'OPENROUTER', rpm: 8, rpd: 40, make: (apiKey, e) => new OpenRouterProvider({ apiKey, model: e.OPENROUTER_MODEL }) },
};

export const providerNames = (env: Env): string[] => (env.LLM_PROVIDER ?? 'groq').split(',').map((s) => s.trim()).filter(Boolean);

const kind = (name: string) => KINDS[name] ?? (() => { throw new Error(`unknown LLM_PROVIDER ${name}`); })();

/** One raw provider by name (default: the first listed). */
export function createProvider(env: Env, name = providerNames(env)[0] ?? 'groq'): LLMProvider {
  const k = kind(name);
  return env[k.key] ? k.make(env[k.key]!, env) : unavailableProvider;
}

/** Budgeted fallback chain over every listed provider that has a key. */
export function createLlm(env: Env, warn: (m: string) => void = console.warn): LLMProvider {
  const entries: Entry[] = [];
  const unconfigured: string[] = [];
  for (const name of providerNames(env)) {
    const k = kind(name);
    if (!env[k.key]) { warn(`llm: ${name} skipped, ${k.key} is not set`); unconfigured.push(name); continue; }
    const budget = new LlmBudget(k.make(env[k.key]!, env), {
      rpm: Number(env[`${k.prefix}_RPM`] ?? (name === 'groq' ? env.LLM_RPM : undefined)) || k.rpm,
      rpd: Number(env[`${k.prefix}_RPD`] ?? (name === 'groq' ? env.LLM_RPD : undefined)) || k.rpd,
    });
    entries.push({ name, provider: budget, budget });
  }
  return entries.length ? new FallbackProvider(entries, { unconfigured }) : unavailableProvider;
}
