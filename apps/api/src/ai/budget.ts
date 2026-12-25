import type { LLMProvider } from './provider.js';

export type Priority = 'ask' | 'moderation' | 'commentary' | 'summary' | 'live';
export class LlmBudgetError extends Error {
  constructor(public reason: 'minute' | 'day' | 'circuit') { super(`llm budget: ${reason}`); }
}

// a priority may only spend while MORE than this share of the window is still free; ask gets the last of it
const KEEP_FREE: Record<Priority, number> = { ask: 0, summary: 0.4, moderation: 0.4, commentary: 0.5, live: 0.7 }; // live = extra matches: only while >70% is free
const MIN = 60_000, DAY = 86_400_000;

type Opts = { rpm?: number; rpd?: number; now?: () => number };

// shortcut: in-memory, per process; share the counters (e.g. redis) if the API ever runs as several instances
export class LlmBudget implements LLMProvider {
  private min: number[] = [];
  private day: number[] = [];
  private openUntil = 0;
  private rpm: number;
  private rpd: number;
  private now: () => number;

  constructor(private inner: LLMProvider, o: Opts = {}) {
    this.rpm = o.rpm ?? (Number(process.env.LLM_RPM) || 8);
    this.rpd = o.rpd ?? (Number(process.env.LLM_RPD) || 90);
    this.now = o.now ?? Date.now;
  }

  state() {
    const t = this.now();
    this.min = this.min.filter((x) => x > t - MIN);
    this.day = this.day.filter((x) => x > t - DAY);
    return {
      minuteRemaining: this.rpm - this.min.length,
      dayRemaining: this.rpd - this.day.length,
      minuteLimit: this.rpm,
      dayLimit: this.rpd,
      circuit: t < this.openUntil ? ('open' as const) : ('closed' as const),
      circuitClosesInMs: Math.max(0, this.openUntil - t),
    };
  }

  async complete(req: Parameters<LLMProvider['complete']>[0]): Promise<string> {
    const keep = KEEP_FREE[req.priority ?? 'commentary'];
    const s = this.state();
    if (s.circuit === 'open') throw new LlmBudgetError('circuit');
    if (s.minuteRemaining <= keep * this.rpm) throw new LlmBudgetError('minute');
    if (s.dayRemaining <= keep * this.rpd) throw new LlmBudgetError('day');
    const t = this.now();
    this.min.push(t);
    this.day.push(t);
    try {
      return await this.inner.complete(req);
    } catch (e) {
      const x = e as { status?: number; retryAfterMs?: number };
      if (x.status === 429) this.openUntil = this.now() + (x.retryAfterMs ?? MIN);
      throw e;
    }
  }
}
