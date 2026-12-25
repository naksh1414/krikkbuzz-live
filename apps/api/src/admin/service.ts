import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { LlmBudget } from '../ai/budget.js';
import { FallbackProvider } from '../ai/fallback.js';
import { snapshot } from '../ai/metrics.js';
import { KINDS, providerNames, type LLMProvider } from '../ai/provider.js';
import type { ChatService } from '../chat/service.js';
import { ballEvents } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Hub } from '../realtime/hub.js';
import type { OpenRouterCredits } from './credits.js';
import { httpEvents } from './httpLog.js';
import * as repo from './repository.js';

// balls carry no timestamp: remember when each match last produced one (unknown until the first ball after boot)
const lastBallAt = new Map<string, number>();
ballEvents.on('ball', (b: Ball) => lastBallAt.set(b.matchId, Date.now()));

const LOOP_RES_MS = 10;
const loop = monitorEventLoopDelay({ resolution: LOOP_RES_MS }); // samples include the timer period itself, subtracted below
loop.enable();

type Env = Record<string, string | undefined>;
const HOSTS: Record<string, string> = { groq: 'api.groq.com', gemini: 'generativelanguage.googleapis.com', openrouter: 'openrouter.ai' };

/** one failing section must not blank the dashboard */
async function soft<T>(name: string, f: () => Promise<T> | T): Promise<T | { error: string }> {
  try { return await f(); } catch (e) { console.error(`admin ${name} failed`, e); return { error: 'unavailable' }; }
}

export const maskEmail = (e: string): string => {
  const [user = '', domain = ''] = e.split('@');
  return `${user.slice(0, 1)}***@${domain.slice(0, 1)}***`;
};

export class AdminService {
  private cache?: { v: unknown; exp: number };

  constructor(private d: { hub: Hub; llm: LLMProvider; chat: ChatService; credits: () => Promise<OpenRouterCredits>; env: Env }) {}

  async overview(): Promise<unknown> {
    if (this.cache && this.cache.exp > Date.now()) return this.cache.v;
    const mem = process.memoryUsage();
    const ws = this.d.hub.counts();
    const v = {
      generatedAt: new Date().toISOString(),
      system: {
        uptimeSec: Math.round(process.uptime()), node: process.version,
        memoryMb: { rss: mb(mem.rss), heapUsed: mb(mem.heapUsed), heapTotal: mb(mem.heapTotal) },
        eventLoopLagMs: { mean: lag(loop.mean), p99: lag(loop.percentile(99)) },
      },
      db: await soft('db', async () => ({ ok: true, latencyMs: await repo.dbPing() })),
      websockets: ws,
      live: await soft('live', async () => (await repo.liveMatches()).map((m) => {
        const at = lastBallAt.get(m.id);
        return { ...m, lastBallAgeSec: at ? Math.round((Date.now() - at) / 1000) : null, wsClients: ws.perMatch[m.id] ?? 0 };
      })),
      totals: await soft('totals', repo.totals),
    };
    loop.reset(); // next read covers the time since this one
    this.cache = { v, exp: Date.now() + 2000 };
    return v;
  }

  async ai(): Promise<unknown> {
    const status = this.d.llm instanceof FallbackProvider ? this.d.llm.status() : { last: undefined, providers: [] };
    const m = snapshot();
    const chain = providerNames(this.d.env);
    const credits = await soft('credits', this.d.credits);
    return {
      generatedAt: new Date().toISOString(),
      lastUsed: status.last ?? null,
      providers: Object.keys(KINDS).map((name) => {
        const s = status.providers.find((p) => p.name === name) as { model?: string; circuit?: string; circuitClosesInMs?: number; budget?: ReturnType<LlmBudget['state']> } | undefined;
        const c = m.calls[name];
        const b = s?.budget;
        return {
          name,
          configured: Boolean(this.d.env[KINDS[name]!.key]), // never the key itself
          inChain: chain.includes(name),
          model: s?.model ?? (this.d.env[`${KINDS[name]!.prefix}_MODEL`] || KINDS[name]!.model),
          circuit: s?.circuit ?? null,
          circuitClosesInSec: s?.circuitClosesInMs ? Math.ceil(s.circuitClosesInMs / 1000) : 0,
          budget: b ? { // counted here
            minute: { used: b.minuteLimit - b.minuteRemaining, limit: b.minuteLimit, remaining: b.minuteRemaining },
            day: { used: b.dayLimit - b.dayRemaining, limit: b.dayLimit, remaining: b.dayRemaining },
            ownCircuit: b.circuit,
          } : null,
          calls: c ? { ...c, avgLatencyMs: c.calls ? Math.round(c.latencyMsTotal / c.calls) : null } : null, // counted here
          rateLimitHeaders: m.rateHeaders[HOSTS[name]!] ?? null, // provider reported
          credits: name === 'openrouter' ? credits : null, // provider reported
        };
      }),
      fallbacks: pick(m.counters, 'fallback.'),
      groundingRejected: pick(m.counters, 'grounding.'),
    };
  }

  /** the three sections in one response, so the dashboard polls once per refresh */
  async dashboard(limit: number): Promise<unknown> {
    const [overview, ai, activity] = await Promise.all([soft('overview', () => this.overview()), soft('ai', () => this.ai()), soft('activity', () => this.activity(limit))]);
    return { overview, ai, activity };
  }

  async activity(limit: number): Promise<unknown> {
    return {
      generatedAt: new Date().toISOString(),
      signups: await soft('signups', async () => (await repo.recentSignups(limit)).map((u) => ({ ...u, email: maskEmail(u.email) }))),
      chatModeration: {
        blockedCount: this.d.chat.blocked.count,
        lastBlockedAt: this.d.chat.blocked.recent[0]?.at ?? null,
        recent: this.d.chat.blocked.recent.slice(0, limit),
      },
      predictionsPerMinute: await soft('predictions', () => repo.predictionsPerMinute(15)),
      httpErrors: httpEvents.slice(-limit).reverse(),
    };
  }
}

const mb = (n: number) => Math.round(n / 1048576);
const round = (n: number) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);
const lag = (ns: number) => Math.max(0, round(ns / 1e6 - LOOP_RES_MS));
const pick = (o: Record<string, number>, prefix: string) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));
