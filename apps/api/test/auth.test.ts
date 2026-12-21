import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { requireAuth, requireRole } = await import('../src/auth/middleware.js');

const app = buildApp({ authLimiter: { allow: () => true } }); // throttle tested separately below
app.get('/t/admin', requireAuth, requireRole('admin'), (_q, r) => { r.json({ ok: true }); });

const creds = { email: 'a@b.com', name: 'Al', password: 'password1' };

beforeAll(migrate);
beforeEach(async () => {
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries RESTART IDENTITY CASCADE');
  await migrate(); // reseed
});
afterAll(() => pool.end());

describe('health', () => {
  it('ok', async () => {
    const r = await request(app).get('/api/health');
    expect(r.body).toEqual({ status: 'ok' });
  });
});

describe('signup', () => {
  it('201 fan, no hash', async () => {
    const r = await request(app).post('/api/auth/signup').send(creds);
    expect(r.status).toBe(201);
    expect(r.body.token).toBeTruthy();
    expect(r.body.user.role).toBe('fan');
    expect(JSON.stringify(r.body)).not.toContain('password_hash');
  });
  it('duplicate 409', async () => {
    await request(app).post('/api/auth/signup').send(creds);
    expect((await request(app).post('/api/auth/signup').send(creds)).status).toBe(409);
  });
  it('short password 400', async () => {
    expect((await request(app).post('/api/auth/signup').send({ ...creds, password: 'short' })).status).toBe(400);
  });
  it('bad email 400', async () => {
    expect((await request(app).post('/api/auth/signup').send({ ...creds, email: 'nope' })).status).toBe(400);
  });
});

describe('login', () => {
  beforeEach(async () => { await request(app).post('/api/auth/signup').send(creds); });
  it('ok', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: creds.email, password: creds.password });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect(r.body.user.password_hash).toBeUndefined();
  });
  it('wrong password 401', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: creds.email, password: 'wrongpass1' })).status).toBe(401);
  });
  it('unknown email 401', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: 'x@y.com', password: 'password1' })).status).toBe(401);
  });
});

describe('roles', () => {
  it('fan 403, admin 200, none 401', async () => {
    const fan = (await request(app).post('/api/auth/signup').send(creds)).body.token;
    const admin = (await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'adminpass1' })).body.token;
    expect((await request(app).get('/t/admin').set('Authorization', `Bearer ${fan}`)).status).toBe(403);
    expect((await request(app).get('/t/admin').set('Authorization', `Bearer ${admin}`)).status).toBe(200);
    expect((await request(app).get('/t/admin')).status).toBe(401);
  });
});

describe('seed', () => {
  it('demo match exists', async () => {
    const r = await pool.query("SELECT 1 FROM matches WHERE id='demo'");
    expect(r.rowCount).toBe(1);
  });
});

describe('auth throttle', () => {
  it('11th wrong login for one email gets 429, never a token', async () => {
    const a = buildApp();
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await request(a).post('/api/auth/login').send({ email: 'X@y.com', password: 'wrongwrong' })).status;
    expect(last).toBe(429);
    expect((await request(a).post('/api/auth/login').send({ email: 'x@Y.com', password: 'wrongwrong' })).status).toBe(429);
  });

  it('30 distinct signups from one ip all succeed', async () => {
    const a = buildApp();
    for (let i = 0; i < 30; i++) {
      const r = await request(a).post('/api/auth/signup').send({ ...creds, email: `fan${i}@b.com` });
      expect(r.status).toBe(201);
    }
  });
});
