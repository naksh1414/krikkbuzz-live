import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { call, signup, adminToken, uniq } from '../lib.js';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (payload: object, secret: string, alg = 'HS256') => {
  const h = `${b64({ alg, typ: 'JWT' })}.${b64(payload)}`;
  return `${h}.${createHmac('sha256', secret).update(h).digest('base64url')}`;
};
// expired/forged-claim tests are only meaningful when this matches the server secret
const SECRET = process.env.QA_JWT_SECRET ?? 'change-me';
const now = () => Math.floor(Date.now() / 1000);
const sim = (token?: string, headers?: Record<string, string>) => call('POST', '/api/matches/demo/simulate', { token, headers, body: { count: 1 } });
const subOf = (t: string) => JSON.parse(Buffer.from(t.split('.')[1]!, 'base64url').toString()).sub;

describe('JWT', () => {
  it('alg none rejected', async () => {
    const f = await signup();
    for (const alg of ['none', 'None', 'NONE']) {
      const t = `${b64({ alg, typ: 'JWT' })}.${b64({ sub: subOf(f.token), exp: now() + 999 })}.`;
      expect((await call('POST', '/api/matches/demo/chat', { token: t, body: { text: 'x' } })).status, alg).toBe(401);
    }
  });
  it('tampered payload (sub -> admin) with original signature rejected', async () => {
    const f = await signup();
    const [h, p, s] = f.token.split('.');
    const pl = JSON.parse(Buffer.from(p!, 'base64url').toString());
    pl.sub = 1; pl.role = 'admin';
    expect((await sim(`${h}.${b64(pl)}.${s}`)).status).toBe(401);
  });
  it('stripped / garbage signature rejected', async () => {
    const f = await signup();
    const [h, p] = f.token.split('.');
    for (const t of [`${h}.${p}.`, `${h}.${p}.AAAA`, `${h}.${p}`, 'a.b.c', 'x', `${f.token}x`]) expect((await sim(t)).status, t).toBe(401);
  });
  it('expired token rejected (set QA_JWT_SECRET to the server secret for a true check)', async () => {
    expect((await sim(sign({ sub: 1, iat: now() - 9999, exp: now() - 100 }, SECRET))).status).toBe(401);
  });
  it('token signed with the shipped example secret "change-me" rejected', async () => {
    expect((await sim(sign({ sub: 1, exp: now() + 999 }, 'change-me'))).status, 'JWT_SECRET is still the default: anyone can forge an admin token').toBe(401);
  });
  it('wrong alg label / string sub / missing sub / unknown sub rejected', async () => {
    for (const t of [sign({ sub: 1, exp: now() + 99 }, SECRET, 'HS512'), sign({ sub: '1', exp: now() + 99 }, SECRET), sign({ exp: now() + 99 }, SECRET), sign({ sub: 1e9, exp: now() + 99 }, SECRET)])
      expect((await sim(t)).status).toBe(401);
  });
});

describe('bearer handling', () => {
  it('missing / garbled authorization -> 401', async () => {
    const f = await signup();
    for (const h of ['', 'Bearer', 'Bearer ', `Bearer${f.token}`, `bearer ${f.token}x`, `Basic ${f.token}`, `Token ${f.token}`, 'Bearer null', 'Bearer undefined', 'Bearer ' + 'A'.repeat(9000)])
      expect((await call('POST', '/api/matches/demo/chat', { headers: h ? { authorization: h } : {}, body: { text: 'hi' } })).status, h.slice(0, 30)).toBe(401);
  });
});

describe('role escalation', () => {
  it('fan -> simulate is 403; signup cannot set role', async () => {
    const f = await signup();
    expect((await sim(f.token)).status).toBe(403);
    for (const extra of [{ role: 'admin' }, { isAdmin: true }, { user: { role: 'admin' } }]) {
      const r = await call('POST', '/api/auth/signup', { body: { email: `${uniq('esc')}@example.test`, name: 'x', password: 'correct-horse-9', ...extra } });
      if (r.status < 300) {
        expect(r.json.user.role).toBe('fan');
        expect((await sim(r.json.token)).status).toBe(403);
      } else expect(r.status).toBe(400);
    }
  });
  it('spoofed role headers ignored', async () => {
    const f = await signup();
    expect((await sim(f.token, { 'x-user-role': 'admin', 'x-role': 'admin' })).status).toBe(403);
  });
  it('admin works (control)', async () => {
    expect((await sim(await adminToken())).status).toBe(200);
  });
});

describe('credential hygiene', () => {
  it('password / hash never appear in auth responses', async () => {
    const a = await signup();
    const l = await call('POST', '/api/auth/login', { body: { email: a.body.email, password: a.body.password } });
    for (const r of [a, l]) {
      expect(r.text).not.toMatch(/password|hash|\$2[aby]\$/i);
      expect(r.text).not.toContain(a.body.password);
    }
  });
  it('login errors identical for unknown email and wrong password', async () => {
    const a = await signup();
    const x = await call('POST', '/api/auth/login', { body: { email: a.body.email, password: 'wrong-wrong-1' } });
    const y = await call('POST', '/api/auth/login', { body: { email: 'ghost@example.test', password: 'wrong-wrong-1' } });
    expect(x.status).toBe(y.status);
    expect(x.text).toBe(y.text);
  });
  it('login timing: known vs unknown email within 35% (median of 7)', async () => {
    const a = await signup();
    const t = async (email: string) => { const s = performance.now(); await call('POST', '/api/auth/login', { body: { email, password: 'wrong-wrong-1' } }); return performance.now() - s; };
    const k: number[] = [], u: number[] = [];
    for (let i = 0; i < 7; i++) { k.push(await t(a.body.email)); u.push(await t(`${uniq('ghost')}@example.test`)); }
    const med = (x: number[]) => [...x].sort((p, q) => p - q)[3]!;
    expect(Math.abs(med(k) - med(u)) / Math.max(med(k), med(u))).toBeLessThan(0.35);
  });
  it('brute force: 30 wrong logins throttled (429), never 500', async () => {
    const a = await signup();
    const codes: number[] = [];
    for (let i = 0; i < 30; i++) codes.push((await call('POST', '/api/auth/login', { body: { email: a.body.email, password: `bad-pass-${i}` } })).status);
    expect(codes.every((c) => c !== 500)).toBe(true);
    expect(codes, 'no login throttling: unlimited password guessing').toContain(429);
  });
});
