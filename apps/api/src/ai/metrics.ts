// In-memory AI counters since boot, read by the admin dashboard. Metadata only, never prompts or keys.
// shortcut: per process and reset on restart; move to a shared store if the API runs as several instances

export type CallStats = {
  calls: number; ok: number; fail: number; rateLimited: number; timeouts: number; budgetRefused: number;
  latencyMsTotal: number; lastError: { kind: string; at: string } | null;
};

const calls = new Map<string, CallStats>();
const counters = new Map<string, number>();
const rateHeaders = new Map<string, { at: string; values: Record<string, string> }>();

const blank = (): CallStats => ({ calls: 0, ok: 0, fail: 0, rateLimited: 0, timeouts: 0, budgetRefused: 0, latencyMsTotal: 0, lastError: null });

export function errorKind(e: unknown): 'rate_limited' | 'timeout' | 'http' | 'bad_response' | 'network' {
  const x = e as { status?: number; name?: string; message?: string };
  if (x?.status === 429) return 'rate_limited';
  if (x?.name === 'AbortError' || /abort|timeout/i.test(x?.message ?? '')) return 'timeout';
  if (typeof x?.status === 'number') return 'http';
  if (/bad response/.test(x?.message ?? '')) return 'bad_response';
  return 'network';
}

/** one attempt against a provider; err undefined = success */
export function recordCall(provider: string, ms: number, err?: unknown): void {
  const s = calls.get(provider) ?? blank();
  calls.set(provider, s);
  s.calls++;
  s.latencyMsTotal += ms;
  if (err === undefined) { s.ok++; return; }
  const kind = errorKind(err);
  s.fail++;
  if (kind === 'rate_limited') s.rateLimited++;
  if (kind === 'timeout') s.timeouts++;
  s.lastError = { kind, at: new Date().toISOString() };
}

/** our own budget refused before any network call */
export function recordBudgetRefusal(provider: string): void {
  const s = calls.get(provider) ?? blank();
  calls.set(provider, s);
  s.budgetRefused++;
}

/** e.g. bump('fallback.commentary'), bump('grounding.ask') */
export const bump = (name: string): void => { counters.set(name, (counters.get(name) ?? 0) + 1); };

/** keeps the last x-ratelimit-* headers a provider host sent (numbers and durations, no secrets) */
export function recordRateHeaders(url: string, headers: { forEach?(cb: (v: string, k: string) => void): void } | undefined): void {
  if (!headers?.forEach) return;
  const values: Record<string, string> = {};
  headers.forEach((v, k) => { if (k.toLowerCase().startsWith('x-ratelimit-')) values[k.toLowerCase()] = v.slice(0, 40); });
  if (Object.keys(values).length) rateHeaders.set(new URL(url).host, { at: new Date().toISOString(), values });
}

export const snapshot = () => ({
  calls: Object.fromEntries(calls),
  counters: Object.fromEntries(counters),
  rateHeaders: Object.fromEntries(rateHeaders),
});
