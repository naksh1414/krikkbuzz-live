import { describe, it, expect } from 'vitest';
import { call, signup, adminToken, allBalls } from '../lib.js';

describe('health', () => {
  it('GET /api/health -> {status:"ok"}', async () => {
    const r = await call('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ status: 'ok' });
  });
});

describe('auth', () => {
  it('signup returns {token,user}, no hash', async () => {
    const r = await signup();
    expect(r.status).toBeGreaterThanOrEqual(200);
    expect(r.status).toBeLessThan(300);
    expect(typeof r.json.token).toBe('string');
    expect(r.json.user).toMatchObject({ email: r.body.email, role: 'fan' });
    expect(r.text).not.toMatch(/password/i);
  });
  it('duplicate email -> 409 (case-insensitive)', async () => {
    const a = await signup();
    expect((await signup({ email: a.body.email })).status).toBe(409);
    expect((await signup({ email: a.body.email.toUpperCase() })).status).toBe(409);
  });
  it('short password / bad email / missing fields -> 400, no token', async () => {
    for (const o of [{ password: 'short' }, { email: 'nope' }, { name: '' }]) {
      const r = await signup(o);
      expect(r.status).toBe(400);
      expect(r.json?.token).toBeUndefined();
    }
    expect((await call('POST', '/api/auth/signup', { body: {} })).status).toBe(400);
  });
  it('login ok -> {token,user}; wrong password / unknown email -> 401, no token', async () => {
    const a = await signup();
    const ok = await call('POST', '/api/auth/login', { body: { email: a.body.email, password: a.body.password } });
    expect(ok.status).toBe(200);
    expect(ok.json.token).toBeTruthy();
    expect(ok.json.user.email).toBe(a.body.email);
    for (const b of [{ email: a.body.email, password: 'wrong-password-1' }, { email: 'ghost@example.test', password: 'whatever-123' }]) {
      const r = await call('POST', '/api/auth/login', { body: b });
      expect(r.status).toBe(401);
      expect(r.json?.token).toBeUndefined();
    }
  });
  it('malformed JSON -> 400, never 500', async () => {
    const r = await call('POST', '/api/auth/login', { raw: '{bad', headers: { 'content-type': 'application/json' } });
    expect(r.status).toBe(400);
  });
});

describe('matches', () => {
  it('GET /api/matches lists demo', async () => {
    const r = await call('GET', '/api/matches');
    expect(r.status).toBe(200);
    expect(r.json.matches.map((m: any) => m.id)).toContain('demo');
  });
  it('balls: integer seq, contiguous, since filters', async () => {
    const r = await call('GET', '/api/matches/demo/balls?since=0');
    expect(r.status).toBe(200);
    const balls = r.json.balls as any[];
    expect(balls.length).toBeGreaterThan(0);
    balls.forEach((b, i) => {
      expect(Number.isInteger(b.seq)).toBe(true);
      if (i) expect(b.seq).toBe(balls[i - 1].seq + 1);
    });
    const mid = balls[Math.floor(balls.length / 2)].seq;
    const part = await allBalls('demo', mid);
    expect(part.every((b) => b.seq > mid)).toBe(true);
    expect(part[0]?.seq).toBe(mid + 1);
  });
  it('balls since beyond latest -> empty list', async () => {
    const r = await call('GET', '/api/matches/demo/balls?since=999999999');
    expect(r.status).toBe(200);
    expect(r.json.balls).toEqual([]);
  });
  it('unknown match -> 404', async () => {
    expect((await call('GET', '/api/matches/nope/balls?since=0')).status).toBe(404);
  });
  it('overs count legal balls only: never more than 6 legal per over; extras are not legal', async () => {
    const balls = await allBalls('demo');
    const cnt = new Map<string, number>();
    for (const b of balls) {
      if (b.extraType === 'wide' || b.extraType === 'noball' || b.extraType === 'no-ball') expect(b.legal, `seq ${b.seq}`).toBe(false);
      expect([1, 2]).toContain(b.innings);
      expect(b.over).toBeGreaterThanOrEqual(0);
      if (b.legal) { const k = `${b.cycle}.${b.innings}.${b.over}`; cnt.set(k, (cnt.get(k) ?? 0) + 1); }
    }
    for (const [k, v] of cnt) expect(v, k).toBeLessThanOrEqual(6);
  });
  it('demo ticks: a new ball within 2x3.5 s', async () => {
    const a = (await allBalls('demo')).at(-1)?.seq ?? 0;
    await new Promise((r) => setTimeout(r, 7000));
    expect((await allBalls('demo')).at(-1)?.seq ?? 0).toBeGreaterThan(a);
  });
});

describe('simulate', () => {
  it('no token 401, fan 403, admin 200 and seq advances', async () => {
    expect((await call('POST', '/api/matches/demo/simulate', { body: { count: 3 } })).status).toBe(401);
    const fan = await signup();
    expect((await call('POST', '/api/matches/demo/simulate', { token: fan.token, body: { count: 3 } })).status).toBe(403);
    const before = (await allBalls('demo')).at(-1)?.seq ?? 0;
    const a = await call('POST', '/api/matches/demo/simulate', { token: await adminToken(), body: { count: 3 } });
    expect(a.status).toBe(200);
    expect((await allBalls('demo')).at(-1)?.seq ?? 0).toBeGreaterThanOrEqual(before + 3);
  });
});
