// OpenRouter is the only provider here with a key-info endpoint; Groq and Gemini free tiers expose no balance API
export type OpenRouterCredits =
  | { status: 'ok'; source: 'provider reported'; limit: number | null; limitRemaining: number | null; usage: number | null; usageDaily: number | null; isFreeTier: boolean | null; checkedAt: string }
  | { status: 'unavailable'; reason: string; checkedAt: string };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** cached reader for GET /api/v1/key; never returns the key or its label */
export function openRouterCredits(apiKey: string | undefined, fetchFn: typeof fetch = fetch, o: { ttlMs?: number; timeoutMs?: number; now?: () => number } = {}) {
  const ttl = o.ttlMs ?? 60_000, now = o.now ?? Date.now;
  let cached: { v: OpenRouterCredits; exp: number } | undefined;

  async function load(): Promise<OpenRouterCredits> {
    const checkedAt = new Date(now()).toISOString();
    if (!apiKey) return { status: 'unavailable', reason: 'not configured', checkedAt };
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 3000);
    try {
      const res = await fetchFn('https://openrouter.ai/api/v1/key', { headers: { authorization: `Bearer ${apiKey}` }, signal: ctl.signal });
      if (!res.ok) return { status: 'unavailable', reason: `http ${res.status}`, checkedAt };
      const d = ((await res.json()) as { data?: Record<string, unknown> }).data ?? {};
      return {
        status: 'ok', source: 'provider reported', checkedAt,
        limit: num(d.limit), limitRemaining: num(d.limit_remaining), usage: num(d.usage), usageDaily: num(d.usage_daily),
        isFreeTier: typeof d.is_free_tier === 'boolean' ? d.is_free_tier : null,
      };
    } catch (e) {
      return { status: 'unavailable', reason: (e as Error).name === 'AbortError' ? 'timeout' : 'network', checkedAt };
    } finally {
      clearTimeout(timer);
    }
  }

  let inflight: Promise<OpenRouterCredits> | undefined;
  const refresh = () => (inflight ??= load().then((v) => { cached = { v, exp: now() + ttl }; return v; }).finally(() => { inflight = undefined; }));

  // stale-while-revalidate: once a value exists, a slow provider never delays the dashboard
  return async (): Promise<OpenRouterCredits> => {
    if (!cached) return refresh();
    if (cached.exp <= now()) void refresh();
    return cached.v;
  };
}
