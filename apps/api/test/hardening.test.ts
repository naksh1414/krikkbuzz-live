import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { attachWs } = await import('../src/realtime/wsServer.js');
const { checkSecrets } = await import('../src/configCheck.js');

const app = buildApp({ authLimiter: { allow: () => true } });
beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

describe('since parsing', () => {
  it.each(['3000000000', '99999999999999999999'])('REST since=%s is not a 500 and returns nothing', async (s) => {
    const r = await request(app).get(`/api/matches/demo/balls?since=${s}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ balls: [] });
  });
  it.each(['abc', '1.5', '-1'])('REST since=%s is 400', async (s) => {
    expect((await request(app).get(`/api/matches/demo/balls?since=${s}`)).status).toBe(400);
  });
  it('WS huge or bad since does not crash replay', async () => {
    const server = http.createServer();
    attachWs(server);
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as AddressInfo).port;
    for (const s of ['3000000000', 'abc']) {
      const ws = new WebSocket(`ws://localhost:${port}/ws?matchId=demo&since=${s}`);
      const code = await new Promise<number | 'open'>((res) => {
        ws.on('close', (c) => res(c));
        setTimeout(() => res('open'), 200);
      });
      expect(code === 'open' || code === 1008).toBe(true);
      ws.terminate();
    }
    await new Promise((r) => server.close(r));
  });
});

describe('NUL bytes', () => {
  it('login/signup/path are 4xx, never 500', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'a\u0000b@x.co', password: 'x' })).status).toBe(400);
    expect((await request(app).post('/api/auth/signup').send({ email: 'ok@x.co', name: 'n\u0000', password: 'password1' })).status).toBe(400);
    expect((await request(app).post('/api/auth/signup').send({ email: 'ok@x.co', name: 'n', password: 'pass\u0000word1' })).status).toBe(400);
    expect((await request(app).get('/api/matches/%00/balls')).status).toBe(404);
    expect((await request(app).get('/api/matches/demo/balls?since=%00')).status).toBe(404);
  });
});

describe('headers and 404', () => {
  it('hardened headers on json, no x-powered-by, no-store on auth', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(r.headers['x-frame-options']).toBe('DENY');
    const a = await request(app).post('/api/auth/login').send({ email: 'x@y.co', password: 'nopenope' });
    expect(a.headers['cache-control']).toBe('no-store');
  });
  it('unknown api path is json 404', async () => {
    const r = await request(app).get('/api/nope');
    expect(r.status).toBe(404);
    expect(r.headers['content-type']).toMatch(/json/);
  });
});

describe('checkSecrets', () => {
  const ok = { JWT_SECRET: 'a'.repeat(16), ADMIN_PASSWORD: 'b'.repeat(16) };
  it('refuses weak JWT_SECRET outside test', () => {
    expect(() => checkSecrets({ ...ok, JWT_SECRET: 'short' })).toThrow();
    expect(() => checkSecrets({ ...ok, JWT_SECRET: 'change-me' })).toThrow();
    expect(() => checkSecrets({ ...ok, JWT_SECRET: 'change-me', NODE_ENV: 'test' })).not.toThrow();
    expect(() => checkSecrets(ok)).not.toThrow();
  });
  it('refuses weak ADMIN_PASSWORD only in production', () => {
    expect(() => checkSecrets({ ...ok, ADMIN_PASSWORD: 'change-me', NODE_ENV: 'production' })).toThrow();
    expect(() => checkSecrets({ ...ok, ADMIN_PASSWORD: 'short', NODE_ENV: 'production' })).toThrow();
    expect(() => checkSecrets({ ...ok, ADMIN_PASSWORD: 'change-me', NODE_ENV: 'development' })).not.toThrow();
  });
});
