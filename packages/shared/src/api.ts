import type { AuthResult, Ball, Bucket, ChatMsg, FullScorecard, InningsSummary, MatchDetail, MatchSummary, NewsFeed, Prediction, Row } from './types';

const TOKEN_KEY = 'krik_token';
const BASE = '/api';

export class ApiError extends Error {
  constructor(public status: number, message: string, public retryAfterSec?: number) { super(message); }
}
/** server already has this request running (same Idempotency-Key): not a failure */
export const isPending = (e: unknown) => e instanceof ApiError && e.status === 409 && e.message === 'request in progress';

export const tokenStore = {
  get(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set(t: string): void { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* storage blocked */ } },
  clear(): void { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } },
};

/** one key per user action; matches the server's [A-Za-z0-9_-]{8,64} */
export const newKey = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Init = { method?: string; body?: unknown; key?: string; signal?: AbortSignal };

async function once<T>(path: string, init: Init): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(BASE + path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.key ? { 'Idempotency-Key': init.key } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { error: msg, retryAfterSec: s } = data as { error?: unknown; retryAfterSec?: unknown };
    const wait = typeof s === 'number' ? s : Number(res.headers.get('Retry-After')) || undefined;
    throw new ApiError(res.status, typeof msg === 'string' ? msg : `Request failed (${res.status})`, wait);
  }
  return data as T;
}

// keyed requests are safe to resend: a lost response or an in-progress 409 is retried with the same key
export async function request<T>(path: string, init: Init = {}, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await once<T>(path, init); } catch (e) {
      const retry = init.key && i < tries && (isPending(e) || e instanceof TypeError); // TypeError: network failure
      if (!retry) throw e;
      await sleep(isPending(e) ? ((e as ApiError).retryAfterSec ?? 1) * 1000 : 500 * i);
    }
  }
}

const m = (id: string) => `/matches/${encodeURIComponent(id)}`;

export const login = (email: string, password: string) =>
  request<AuthResult>('/auth/login', { body: { email, password } });
export const signup = (email: string, password: string, name: string) =>
  request<AuthResult>('/auth/signup', { body: { email, password, name } });
export const getMatches = (signal?: AbortSignal) => request<{ matches: MatchSummary[] }>('/matches', { signal }).then((r) => r.matches);
export const getMatch = (id: string) => request<MatchDetail>(m(id));
export const getScorecard = (id: string) => request<FullScorecard>(`${m(id)}/scorecard`);
export const getBalls = (id: string, since = 0) =>
  request<{ balls: Ball[] }>(`${m(id)}/balls?since=${since}`).then((r) => r.balls);
export const predict = (id: string, p: { innings: 1 | 2; over: number; bucket: Bucket }) =>
  request<{ prediction: Prediction }>(`${m(id)}/predictions`, { body: p, key: newKey() }).then((r) => r.prediction);
export const getLeaderboard = (id: string) =>
  request<{ leaderboard: Row[] }>(`${m(id)}/leaderboard`).then((r) => r.leaderboard);
export const getChat = (id: string, limit = 50) =>
  request<{ messages: ChatMsg[] }>(`${m(id)}/chat?limit=${limit}`).then((r) => r.messages);
export const sendChat = (id: string, text: string) => request<unknown>(`${m(id)}/chat`, { body: { text }, key: newKey() });
export const ask = (id: string, question: string, signal?: AbortSignal) =>
  request<{ answer: string }>(`${m(id)}/ask`, { body: { question }, signal }).then((r) => r.answer);
export const getNews = (limit = 8) => request<NewsFeed>(`/news?limit=${limit}`);

/** Keeps only the newest cycle (a live id replays matches) and drops rows without highlights. */
export const latestSummaries = (rows: InningsSummary[]): InningsSummary[] => {
  const top = Math.max(-1, ...rows.map((r) => r.cycle));
  return rows.filter((r) => r.cycle === top && Array.isArray(r.highlights) && r.highlights.length > 0).sort((a, b) => a.innings - b.innings);
};
export const getSummaries = (id: string, signal?: AbortSignal) =>
  request<{ summaries: InningsSummary[] }>(`${m(id)}/summaries`, { signal }).then((r) => latestSummaries(r.summaries ?? []));
