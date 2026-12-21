import WebSocket from 'ws';

// vitest itself sets BASE_URL='/', so only an absolute url counts
export const BASE = (/^https?:/.test(process.env.BASE_URL ?? '') ? process.env.BASE_URL! : 'http://localhost:4000').replace(/\/$/, '');
export const WS_BASE = BASE.replace(/^http/, 'ws');
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.local';
export const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'change-me';

export type Res = { status: number; headers: Headers; text: string; json: any };

export async function call(method: string, path: string, o: { body?: unknown; raw?: string; token?: string; headers?: Record<string, string> } = {}): Promise<Res> {
  const headers: Record<string, string> = { ...(o.headers ?? {}) };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  let body: string | undefined = o.raw;
  if (o.body !== undefined) { body = JSON.stringify(o.body); headers['content-type'] ??= 'application/json'; }
  const r = await fetch(BASE + path, { method, headers, body });
  const text = await r.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: r.status, headers: r.headers, text, json };
}

let n = 0;
export const uniq = (p = 'u') => `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function signup(over: Partial<{ email: string; name: string; password: string }> = {}) {
  const body = { email: `${uniq('qa')}@example.test`, name: 'QA Fan', password: 'correct-horse-9', ...over };
  const r = await call('POST', '/api/auth/signup', { body });
  return { ...r, body, token: r.json?.token as string, user: r.json?.user };
}

export async function adminToken(): Promise<string> {
  const r = await call('POST', '/api/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  if (r.status !== 200) throw new Error(`admin login failed: ${r.status} ${r.text}`);
  return r.json.token;
}

export async function allBalls(matchId = 'demo', since = 0): Promise<any[]> {
  const r = await call('GET', `/api/matches/${matchId}/balls?since=${since}`);
  return r.json?.balls ?? [];
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function pct(a: number[], p: number): number {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

/** Open a ws; resolves once open, rejects on error/close-before-open. */
export function openWs(query: string): Promise<WebSocket> {
  return new Promise((res, rej) => {
    const w = new WebSocket(`${WS_BASE}/ws?${query}`);
    w.once('open', () => res(w));
    w.once('error', rej);
    w.once('unexpected-response', (_q, r) => rej(new Error(`http ${r.statusCode}`)));
    w.once('close', (c) => rej(new Error(`closed ${c}`)));
  });
}

/** Collect parsed ball messages for `ms`. */
export function collect(w: WebSocket, ms: number): Promise<any[]> {
  const out: any[] = [];
  w.on('message', (d) => { try { const m = JSON.parse(String(d)); if (m.type === 'ball') out.push(m); } catch { /* ignore */ } });
  return sleep(ms).then(() => out);
}
