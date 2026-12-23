// Composition root: the only place concrete implementations are chosen and wired.
import { startCommentary } from './ai/commentary.js';
import { startOverSummaries } from './ai/overSummary.js';
import { startSummaries } from './ai/summary.js';
import { LlmBudget } from './ai/budget.js';
import { createProvider, type LLMProvider } from './ai/provider.js';
import { ChatService } from './chat/service.js';
import { config } from './config.js';
import { createLimiter, type Limiter } from './chat/rateLimit.js';
import type { Broadcaster } from './ports.js';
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
  authLimiter: Limiter;
  authIpLimiter: Limiter;
  askLimiter: Limiter;
  simulator(matchId: string): Simulator;
  /** register ball-event listeners; returns stop */
  start(): () => void;
};

export function buildContainer(deps: Deps = {}): Container {
  const hub = new Hub();
  const out: Broadcaster = deps.broadcaster ?? hub;
  const llm = deps.llm ?? new LlmBudget(createProvider(process.env));
  const sims = new Map<string, Simulator>();
  return {
    hub,
    llm,
    news: new NewsService(httpFetcher(process.env.NEWS_FEED_URL || 'https://feeds.bbci.co.uk/sport/cricket/rss.xml'), sampleNews, process.env.NEWS_FEED_NAME || 'BBC Sport'),
    chat: new ChatService(out, createLimiter(5, 10_000), llm),
    askLimiter: createLimiter(10, 60_000),
    authLimiter: deps.authLimiter ?? createLimiter(10, 60_000),
    authIpLimiter: createLimiter(config.authIpRatePerMin, 60_000),
    start() {
      const stops = [startPredictions(out), startCommentary(llm, out), startSummaries(llm, out), startOverSummaries(llm, out)];
      return () => stops.forEach((s) => s());
    },
    simulator(id) {
      let s = sims.get(id);
      if (!s) sims.set(id, (s = createSimulator(id)));
      return s;
    },
  };
}
