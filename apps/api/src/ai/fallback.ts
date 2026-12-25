import { LlmBudget, LlmBudgetError } from './budget.js';
import { recordBudgetRefusal, recordCall } from './metrics.js';
import type { LLMProvider } from './provider.js';

export type Entry = { name: string; provider: LLMProvider; budget?: LlmBudget; model?: string };
type Req = Parameters<LLMProvider['complete']>[0];

const RATE_LIMIT_COOLDOWN = 60_000, FAIL_COOLDOWN = 30_000;

// Tries providers in priority order; each failure cools that provider down and moves on within one total time cap.
export class FallbackProvider implements LLMProvider {
  private openUntil = new Map<string, number>();
  private last?: string;

  constructor(private entries: Entry[], private o: { capMs?: number; now?: () => number; unconfigured?: string[] } = {}) {}

  async complete(req: Req): Promise<string> {
    const now = this.o.now ?? Date.now;
    const deadline = now() + (this.o.capMs ?? 9000);
    let err: unknown = new Error('no llm provider available');
    for (const e of this.entries) {
      const left = deadline - now();
      if (left <= 0) break;
      if (now() < (this.openUntil.get(e.name) ?? 0)) continue;
      const t0 = now();
      try {
        const out = await e.provider.complete({ ...req, timeoutMs: Math.min(req.timeoutMs ?? 4000, left) });
        this.last = e.name; // metadata only, never prompts
        recordCall(e.name, now() - t0);
        return out;
      } catch (x) {
        err = x;
        if (x instanceof LlmBudgetError) { recordBudgetRefusal(e.name); continue; } // own budget refused: nothing wrong with the provider
        recordCall(e.name, now() - t0, x);
        const { status, retryAfterMs } = x as { status?: number; retryAfterMs?: number };
        this.openUntil.set(e.name, now() + (status === 429 ? (retryAfterMs ?? RATE_LIMIT_COOLDOWN) : FAIL_COOLDOWN));
      }
    }
    throw err;
  }

  status() {
    const t = (this.o.now ?? Date.now)();
    return {
      last: this.last,
      providers: [...this.entries.map((e) => {
        const closesIn = Math.max(0, (this.openUntil.get(e.name) ?? 0) - t);
        return { name: e.name, model: e.model, configured: true as boolean, circuit: closesIn > 0 ? 'open' : 'closed', circuitClosesInMs: closesIn, budget: e.budget?.state() };
      }), ...(this.o.unconfigured ?? []).map((name) => ({ name, configured: false }))],
    };
  }
}
