// Shapes of the admin endpoints; a section may come back as { error } when its source failed
export type Soft<T> = T | { error: string };
export const failed = <T,>(v: Soft<T> | undefined): v is { error: string } => !!v && typeof v === 'object' && 'error' in v;

export type LiveMatch = {
  id: string; title: string; status: string; teamA: string | null; teamB: string | null;
  seq: number | null; cycle: number | null; innings: number | null; over: number | null; ballInOver: number | null;
  runs: number; wickets: number; archives: number; lastBallAgeSec: number | null; wsClients: number;
};

export type Overview = {
  generatedAt: string;
  system: { uptimeSec: number; node: string; memoryMb: { rss: number; heapUsed: number; heapTotal: number }; eventLoopLagMs: { mean: number; p99: number } };
  db: Soft<{ ok: boolean; latencyMs: number }>;
  websockets: { total: number; perMatch: Record<string, number> };
  live: Soft<LiveMatch[]>;
  totals: Soft<Record<string, number>>;
};

type Window = { used: number; limit: number; remaining: number };
export type Credits =
  | { status: 'ok'; source: string; limit: number | null; limitRemaining: number | null; usage: number | null; usageDaily: number | null; isFreeTier: boolean | null; checkedAt: string }
  | { status: 'unavailable'; reason: string; checkedAt: string };

export type Provider = {
  name: string; configured: boolean; inChain: boolean; model: string;
  circuit: 'open' | 'closed' | null; circuitClosesInSec: number;
  budget: { minute: Window; day: Window; ownCircuit: 'open' | 'closed' } | null;
  calls: { calls: number; latencyMsTotal: number; ok: number; fail: number; rateLimited: number; timeouts: number; budgetRefused: number; avgLatencyMs: number | null; lastError: { kind: string; at: string } | null } | null;
  rateLimitHeaders: { at: string; values: Record<string, string> } | null;
  credits: Soft<Credits> | null;
};

export type AiStatus = { generatedAt: string; lastUsed: string | null; providers: Provider[]; fallbacks: Record<string, number>; groundingRejected: Record<string, number> };

export type Activity = {
  generatedAt: string;
  signups: Soft<{ id: number; email: string; role: string; at: string }[]>;
  chatModeration: { blockedCount: number; lastBlockedAt: string | null; recent: { at: string; matchId: string; reason?: string; text: string }[] };
  predictionsPerMinute: Soft<{ minute: string; n: number }[]>;
  httpErrors: { at: string; method: string; route: string; status: number }[];
};
