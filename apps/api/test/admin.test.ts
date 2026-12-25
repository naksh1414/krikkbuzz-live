import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';
process.env.LLM_PROVIDER = 'groq,gemini,openrouter';
process.env.GROQ_API_KEY = 'gsk-fake-groq-key-material';
process.env.OPENROUTER_API_KEY = 'sk-or-fake-openrouter-key-material';
delete process.env.GEMINI_API_KEY;

const { buildApp } = await import('../src/app.js');
const { buildContainer } = await import('../src/container.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { AdminService, maskEmail } = await import('../src/admin/service.js');
const { openRouterCredits } = await import('../src/admin/credits.js');
const { FallbackProvider } = await import('../src/ai/fallback.js');
const { snapshot } = await import('../src/ai/metrics.js');

const keyInfo = { data: { label: 'sk-or-v1-abc...xyz', limit: 10, limit_remaining: 7.5, usage: 2.5, usage_daily: 0.5, is_free_tier: true } };
const fakeFetch = (async () => new Response(JSON.stringify(keyInfo), { status: 200 })) as unknown as typeof fetch;

const c = buildContainer({ authLimiter: { allow: () => true } });
c.admin = new AdminService({ hub: c.hub, llm: c.llm, chat: c.chat, credits: openRouterCredits(process.env.OPENROUTER_API_KEY, fakeFetch), env: process.env });
const app = buildApp({ container: c });
const PATHS = ['/api/admin/overview', '/api/admin/ai', '/api/admin/activity?limit=10', '/api/admin/dashboard?limit=10'];
let admin = '', fan = '';

beforeAll(async () => {
  await migrate();
  await pool.query("DELETE FROM users WHERE email='adminfan@b.com'");
  fan = (await request(app).post('/api/auth/signup').send({ email: 'adminfan@b.com', name: 'Fan', password: 'password1' })).body.token;
  admin = (await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'adminpass1' })).body.token;
});
afterAll(() => pool.end());

describe('admin endpoints', () => {
  it.each(PATHS)('%s: 401 without token, 403 for a fan, 200 for admin', async (p) => {
    expect((await request(app).get(p)).status).toBe(401);
    expect((await request(app).get(p).set('Authorization', `Bearer ${fan}`)).status).toBe(403);
    const r = await request(app).get(p).set('Authorization', `Bearer ${admin}`);
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    const text = JSON.stringify(r.body);
    for (const k of [process.env.GROQ_API_KEY!, process.env.OPENROUTER_API_KEY!, process.env.JWT_SECRET!, process.env.ADMIN_PASSWORD!, 'sk-or-v1']) expect(text).not.toContain(k);
  });

  it('overview has system, db, websockets, live matches and totals', async () => {
    const r = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${admin}`);
    expect(r.body.db.ok).toBe(true);
    expect(r.body.websockets).toEqual({ total: 0, perMatch: {} });
    expect(r.body.live.map((m: { id: string }) => m.id)).toContain('demo');
    expect(r.body.totals.admins).toBeGreaterThanOrEqual(1);
  });

  it('ai lists every provider, configured from env only, OpenRouter credits provider reported', async () => {
    const r = await request(app).get('/api/admin/ai').set('Authorization', `Bearer ${admin}`);
    const by = Object.fromEntries(r.body.providers.map((p: { name: string }) => [p.name, p]));
    expect(by.groq).toMatchObject({ configured: true, inChain: true, circuit: 'closed', budget: { minute: { used: 0, limit: 8, remaining: 8 } } });
    expect(by.gemini).toMatchObject({ configured: false, budget: null });
    expect(by.openrouter.credits).toMatchObject({ status: 'ok', source: 'provider reported', limitRemaining: 7.5, usage: 2.5 });
    expect(by.groq.credits).toBeNull();
  });

  it('dashboard combines the three sections', async () => {
    const r = await request(app).get('/api/admin/dashboard').set('Authorization', `Bearer ${admin}`);
    expect(Object.keys(r.body)).toEqual(['overview', 'ai', 'activity']);
    expect(r.body.ai.providers).toHaveLength(3);
  });

  it('activity masks emails and clamps limit', async () => {
    const r = await request(app).get('/api/admin/activity?limit=5').set('Authorization', `Bearer ${admin}`);
    expect(r.body.signups[0].email).toBe('a***@b***');
    expect((await request(app).get('/api/admin/activity?limit=999').set('Authorization', `Bearer ${admin}`)).status).toBe(400);
  });

  it('records 429s in the activity list', async () => {
    const limited = buildContainer();
    limited.apiIpLimiter = { allow: () => false };
    const app2 = buildApp({ container: limited });
    await request(app2).get('/api/matches?x=1');
    const r = await request(app).get('/api/admin/activity').set('Authorization', `Bearer ${admin}`);
    expect(r.body.httpErrors[0]).toMatchObject({ route: '/api/matches', status: 429, method: 'GET' });
  });
});

describe('openRouterCredits', () => {
  it('parses key info, caches it for the ttl, then refreshes in the background', async () => {
    let n = 0, t = 0;
    const f = (async () => { n++; return new Response(JSON.stringify(keyInfo)); }) as unknown as typeof fetch;
    const read = openRouterCredits('k', f, { now: () => t });
    expect(await read()).toMatchObject({ status: 'ok', limit: 10, limitRemaining: 7.5, usageDaily: 0.5, isFreeTier: true });
    expect(JSON.stringify(await read())).not.toContain('label');
    t = 60_001;
    await read(); // serves the cached value, refreshes in the background
    await new Promise((r) => setTimeout(r, 0));
    expect(n).toBe(2);
  });
  it('401 is unavailable', async () => {
    const f = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch;
    expect(await openRouterCredits('k', f)()).toMatchObject({ status: 'unavailable', reason: 'http 401' });
  });
  it('timeout is unavailable', async () => {
    const hang = ((_u: string, o: { signal: AbortSignal }) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as unknown as typeof fetch;
    expect(await openRouterCredits('k', hang, { timeoutMs: 10 })()).toMatchObject({ status: 'unavailable', reason: 'timeout' });
  });
  it('no key is unavailable without a request', async () => {
    expect(await openRouterCredits(undefined, (() => { throw new Error('called'); }) as unknown as typeof fetch)()).toMatchObject({ status: 'unavailable', reason: 'not configured' });
  });
});

describe('call counters', () => {
  it('count success, 429 and timeout per provider', async () => {
    const fail = (e: object) => ({ complete: async () => { throw Object.assign(new Error('x'), e); } });
    const f = new FallbackProvider([
      { name: 'm-429', provider: fail({ status: 429 }) },
      { name: 'm-timeout', provider: fail({ name: 'AbortError' }) },
      { name: 'm-ok', provider: { complete: async () => 'ok' } },
    ]);
    await f.complete({ system: 's', user: 'u' });
    const s = snapshot().calls;
    expect(s['m-429']).toMatchObject({ calls: 1, fail: 1, rateLimited: 1, lastError: { kind: 'rate_limited' } });
    expect(s['m-timeout']).toMatchObject({ calls: 1, timeouts: 1, lastError: { kind: 'timeout' } });
    expect(s['m-ok']).toMatchObject({ calls: 1, ok: 1, fail: 0, lastError: null });
  });
  it('maskEmail keeps one letter each side', () => {
    expect(maskEmail('alice@example.com')).toBe('a***@e***');
  });
});
