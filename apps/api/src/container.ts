// Composition root: the only place concrete implementations are chosen and wired.
import { openRouterCredits } from './admin/credits.js';
import { AdminService } from './admin/service.js';
import { startCommentary } from './ai/commentary.js';
import { startOverSummaries } from './ai/overSummary.js';
import { startSummaries } from './ai/summary.js';
import { createLlm, type LLMProvider } from './ai/provider.js';
import { ChatService } from './chat/service.js';
import { config } from './config.js';
import { createLimiter, type Limiter } from './chat/rateLimit.js';
import { startIdempotencyCleanup } from './common/idempotency.js';
import type { Broadcaster, Rng } from './ports.js';
import { startPredictions } from './predictions/service.js';
import { Hub } from './realtime/hub.js';
import { sampleNews } from './news/repository.js';
import { httpFetcher, NewsService } from './news/service.js';
import { createSimulator, type Simulator } from './sim/simulator.js';

export type Deps = { llm?: LLMProvider; broadcaster?: Broadcaster; authLimiter?: Limiter };
export type Container = {
  hub: Hub; // concrete type only for the ws server; services take Broadcaster
  llm: LLMProvider;
  chat: ChatService;
  news: NewsService;
  admin: AdminService;
  authLimiter: Limiter;
  authIpLimiter: Limiter;
  askLimiter: Limiter;
  askIpLimiter: Limiter;
  predictLimiter: Limiter;
  simulateLimiter: Limiter;
  apiIpLimiter: Limiter;
  simulator(matchId: string, rng?: Rng): Simulator; // rng only used on first call per match
  /** register ball-event listeners; returns stop */
  start(): () => void;
};

export function buildContainer(deps: Deps = {}): Container {
  const hub = new Hub();
  const out: Broadcaster = deps.broadcaster ?? hub;
  const llm = deps.llm ?? createLlm(process.env);
  const sims = new Map<string, Simulator>();
  const chat = new ChatService(out, createLimiter(5, 10_000), llm);
  return {
    hub,
    llm,
    chat,
    admin: new AdminService({ hub, llm, chat, credits: openRouterCredits(process.env.OPENROUTER_API_KEY), env: process.env }),
    news: new NewsService(httpFetcher(process.env.NEWS_FEED_URL || 'https://feeds.bbci.co.uk/sport/cricket/rss.xml'), sampleNews, process.env.NEWS_FEED_NAME || 'BBC Sport'),
    askLimiter: createLimiter(config.askRatePerMin, 60_000),
    askIpLimiter: createLimiter(config.askIpRatePerMin, 60_000),
    predictLimiter: createLimiter(config.predictRatePerMin, 60_000),
    simulateLimiter: createLimiter(config.simulateRatePerMin, 60_000),
    apiIpLimiter: createLimiter(config.apiIpRatePerMin, 60_000),
    authLimiter: deps.authLimiter ?? createLimiter(10, 60_000),
    authIpLimiter: createLimiter(config.authIpRatePerMin, 60_000),
    start() {
      const stops = [startPredictions(out), startCommentary(llm, out), startSummaries(llm, out), startOverSummaries(llm, out), startIdempotencyCleanup()];
      return () => stops.forEach((s) => s());
    },
    simulator(id, rng) {
      let s = sims.get(id);
      if (!s) sims.set(id, (s = createSimulator(id, rng, undefined, out)));
      return s;
    },
  };
}
