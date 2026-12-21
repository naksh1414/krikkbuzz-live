import { describe, it, expect } from 'vitest';
import WebSocket from 'ws';
import { WS_BASE, call, allBalls, openWs, collect, sleep } from '../lib.js';

describe('headers', () => {
  it('security headers on API responses', async () => {
    const r = await call('GET', '/api/health');
    expect(r.headers.get('x-powered-by'), 'X-Powered-By leaks framework').toBeNull();
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-frame-options') ?? r.headers.get('content-security-policy')).not.toBeNull();
    expect(r.headers.get('referrer-policy')).not.toBeNull();
  });
  it('auth responses are not cacheable', async () => {
    const r = await call('POST', '/api/auth/login', { body: { email: 'a@b.co', password: 'x' } });
    expect(r.headers.get('cache-control') ?? '').toMatch(/no-store|private/);
  });
});

describe('CORS', () => {
  it('never wildcard with credentials; hostile origin not reflected', async () => {
    const evil = 'https://evil.example';
    for (const [method, path] of [['GET', '/api/matches'], ['OPTIONS', '/api/auth/login'], ['POST', '/api/auth/login']] as const) {
      const r = await call(method, path, { headers: { origin: evil, 'access-control-request-method': 'POST', 'content-type': 'application/json' }, ...(method === 'POST' ? { body: {} } : {}) });
      const acao = r.headers.get('access-control-allow-origin');
      expect(acao === '*' && r.headers.get('access-control-allow-credentials') === 'true', `${method} ${path}`).toBe(false);
      expect(acao, `${method} ${path} reflects hostile origin`).not.toBe(evil);
    }
  });
});

describe('websocket', () => {
  it('unknown matchId rejected, not an open feed', async () => {
    const out = await openWs('matchId=nope&since=0').then(
      (w) => new Promise<string>((res) => { const t = setTimeout(() => { w.terminate(); res('stayed-open'); }, 1500); w.once('close', (c) => { clearTimeout(t); res(`closed ${c}`); }); }),
      (e) => `rejected ${e.message}`,
    );
    expect(out).not.toBe('stayed-open');
  });
  it('missing matchId rejected', async () => {
    expect(await openWs('since=0').then((w) => { w.terminate(); return 'open'; }, () => 'rejected')).toBe('rejected');
  });
  it('huge / non-integer / negative since: no crash, no stale balls, no dups', async () => {
    const latest = (await allBalls('demo')).at(-1)?.seq ?? 0;
    for (const since of ['99999999999999999999', '9007199254740993', 'abc', '1.5', '-5', '1e3', '%27%20OR%201=1', '']) {
      const r = await openWs(`matchId=demo&since=${since}`).then(async (w) => { const m = await collect(w, 800); w.terminate(); return m; }, (e) => e as Error);
      if (r instanceof Error) continue; // clean rejection is fine
      const n = Number(since);
      if (Number.isFinite(n) && n > latest + 5) expect(r.filter((b) => b.seq <= latest), `since=${since}`).toEqual([]);
      const seqs = r.map((b) => b.seq);
      expect(new Set(seqs).size, `dup seq since=${since}`).toBe(seqs.length);
    }
    expect((await call('GET', '/api/health')).status).toBe(200);
  });
  it('replay since=latest-3: missing balls, ordered, no dups, type=ball', async () => {
    const latest = (await allBalls('demo')).at(-1)!.seq;
    const w = await openWs(`matchId=demo&since=${Math.max(0, latest - 3)}`);
    const m = await collect(w, 1500); w.terminate();
    const seqs = m.map((b) => b.seq);
    expect(seqs.length).toBeGreaterThanOrEqual(3);
    expect(seqs[0]).toBe(latest - 2);
    seqs.forEach((s, i) => { if (i) expect(s).toBe(seqs[i - 1] + 1); });
  });
  it('flood: 300 simultaneous connections do not take the API down', async () => {
    const socks = await Promise.allSettled(Array.from({ length: 300 }, () => openWs('matchId=demo&since=999999999')));
    const t = performance.now();
    const h = await call('GET', '/api/health');
    const dt = performance.now() - t;
    socks.forEach((s) => s.status === 'fulfilled' && s.value.terminate());
    expect(h.status).toBe(200);
    expect(dt).toBeLessThan(2000);
    await sleep(300);
    expect((await call('GET', '/api/health')).status).toBe(200);
  });
  it('oversized / garbage client frames do not crash the server', async () => {
    const w = await openWs('matchId=demo&since=999999999');
    w.send('x'.repeat(5_000_000)); w.send('{"type":"chat"'); w.send(Buffer.alloc(1000, 1));
    await sleep(500); w.terminate();
    expect((await call('GET', '/api/health')).status).toBe(200);
  });
  it('hostile Origin on handshake refused', async () => {
    const r = await new Promise<string>((res) => {
      const w = new WebSocket(`${WS_BASE}/ws?matchId=demo&since=999999999`, { headers: { origin: 'https://evil.example' } });
      w.once('open', () => { w.terminate(); res('open'); });
      w.once('error', () => res('rejected'));
      w.once('unexpected-response', () => res('rejected'));
    });
    expect(r, 'ws accepts any Origin (no origin check)').toBe('rejected');
  });
});
