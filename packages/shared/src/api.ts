import type { AuthResult, Ball, Bucket, ChatMsg, FullScorecard, MatchDetail, MatchSummary, NewsFeed, Prediction, Row } from './types';

const TOKEN_KEY = 'krik_token';
const BASE = '/api';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const tokenStore = {
  get(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set(t: string): void { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* storage blocked */ } },
  clear(): void { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } },
};

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  const res = await fetch(BASE + path, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data as { error?: unknown }).error;
    throw new ApiError(res.status, typeof msg === 'string' ? msg : `Request failed (${res.status})`);
  }
  return data as T;
}

const m = (id: string) => `/matches/${encodeURIComponent(id)}`;

export const login = (email: string, password: string) =>
  request<AuthResult>('/auth/login', { body: { email, password } });
export const signup = (email: string, password: string, name: string) =>
  request<AuthResult>('/auth/signup', { body: { email, password, name } });
export const getMatches = () => request<{ matches: MatchSummary[] }>('/matches').then((r) => r.matches);
export const getMatch = (id: string) => request<MatchDetail>(m(id));
export const getScorecard = (id: string) => request<FullScorecard>(`${m(id)}/scorecard`);
export const getBalls = (id: string, since = 0) =>
  request<{ balls: Ball[] }>(`${m(id)}/balls?since=${since}`).then((r) => r.balls);
export const predict = (id: string, p: { innings: 1 | 2; over: number; bucket: Bucket }) =>
  request<{ prediction: Prediction }>(`${m(id)}/predictions`, { body: p }).then((r) => r.prediction);
export const getLeaderboard = (id: string) =>
  request<{ leaderboard: Row[] }>(`${m(id)}/leaderboard`).then((r) => r.leaderboard);
export const getChat = (id: string, limit = 50) =>
  request<{ messages: ChatMsg[] }>(`${m(id)}/chat?limit=${limit}`).then((r) => r.messages);
export const sendChat = (id: string, text: string) => request<unknown>(`${m(id)}/chat`, { body: { text } });
export const ask = (id: string, question: string) =>
  request<{ answer: string }>(`${m(id)}/ask`, { body: { question } }).then((r) => r.answer);
export const getNews = (limit = 8) => request<NewsFeed>(`/news?limit=${limit}`);
