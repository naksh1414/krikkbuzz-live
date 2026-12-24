import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';

process.env.DATABASE_URL = 'postgres://krik:krik@localhost:5433/krik_test';
process.env.JWT_SECRET = 'test-secret';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'adminpass1';

const { buildApp } = await import('../src/app.js');
const { migrate } = await import('../src/db/migrate.js');
const { pool } = await import('../src/db/pool.js');
const { purgeOld } = await import('../src/common/idempotencyRepository.js');

const sent: unknown[] = [];
let broadcast = (msg: unknown) => { sent.push(msg); };
let llmImpl: () => Promise<string> = async () => '{"abusive":false}';
const deps = () => ({ authLimiter: { allow: () => true }, llm: { complete: () => llmImpl() }, broadcaster: { broadcast: (_m: string, msg: unknown) => broadcast(msg) } });
let app = buildApp(deps());

let n = 0;
const user = async () => (await request(app).post('/api/auth/signup').send({ email: `u${++n}@x.com`, name: `U${n}`, password: 'password1' })).body.token as string;
const post = (path: string, t: string, body: object, key?: string) => {
  const r = request(app).post(`/api/matches/demo/${path}`).set('Authorization', `Bearer ${t}`);
  return (key ? r.set('Idempotency-Key', key) : r).send(body);
};
const chat = (t: string, text: string, key?: string) => post('chat', t, { text }, key);
const rows = async () => Number((await pool.query('SELECT count(*) FROM chat_messages')).rows[0].count);
const keys = async () => Number((await pool.query('SELECT count(*) FROM idempotency_keys')).rows[0].count);

beforeAll(migrate);
beforeEach(async () => {
  n = 0; sent.length = 0;
  broadcast = (msg) => { sent.push(msg); };
  llmImpl = async () => '{"abusive":false}';
  app = buildApp(deps());
  await pool.query('TRUNCATE users, matches, balls, predictions, chat_messages, summaries, idempotency_keys RESTART IDENTITY CASCADE');
  await migrate();
});
afterAll(() => pool.end());

describe('Idempotency-Key', () => {
  it('missing key keeps old behaviour; malformed key is 400 and runs nothing', async () => {
    const t = await user();
    expect((await chat(t, 'a')).status).toBe(201);
    expect((await chat(t, 'a')).status).toBe(201);
    for (const k of ['short', 'x'.repeat(65), 'bad key!!']) expect((await chat(t, 'a', k)).status).toBe(400);
    expect(await rows()).toBe(2);
  });
  it('repeat replays status and body without a second row or broadcast', async () => {
    const t = await user();
    const a = await chat(t, 'hello', 'key-00000001');
    const b = await chat(t, 'hello', 'key-00000001');
    expect(a.status).toBe(201);
    expect(a.headers['idempotent-replay']).toBeUndefined();
    expect(b.status).toBe(201);
    expect(b.headers['idempotent-replay']).toBe('true');
    expect(b.body).toEqual(a.body);
    expect(await rows()).toBe(1);
    expect(sent).toHaveLength(1);
  });
  it('two different keys run twice; keys are per user', async () => {
    const t = await user(), u = await user();
    await chat(t, 'x', 'key-00000001');
    await chat(t, 'x', 'key-00000002');
    expect((await chat(u, 'x', 'key-00000001')).headers['idempotent-replay']).toBeUndefined();
    expect(await rows()).toBe(3);
  });
  it('same key, different body or path: 422', async () => {
    const t = await user();
    await chat(t, 'one', 'key-00000001');
    const r = await chat(t, 'two', 'key-00000001');
    expect(r.status).toBe(422);
    expect(r.body).toEqual({ error: 'idempotency key reused with a different request' });
    expect((await post('predictions', t, { innings: 1, over: 0, bucket: '0-5' }, 'key-00000001')).status).toBe(422);
    expect(await rows()).toBe(1);
  });
  it('in flight: second request gets 409 + Retry-After, then replays once done', async () => {
    const t = await user();
    let open!: () => void;
    llmImpl = () => new Promise((r) => { open = () => r('{"abusive":false}'); });
    const first = chat(t, 'you slow', 'key-00000001').then((r) => r);
    while (!open) await new Promise((r) => setTimeout(r, 5));
    const busy = await chat(t, 'you slow', 'key-00000001');
    expect(busy.status).toBe(409);
    expect(busy.body).toEqual({ error: 'request in progress' });
    expect(busy.headers['retry-after']).toBe('1');
    open();
    expect((await first).status).toBe(201);
    expect((await chat(t, 'you slow', 'key-00000001')).headers['idempotent-replay']).toBe('true');
    expect(await rows()).toBe(1);
  });
  it('concurrent identical posts with one key: exactly one row and one broadcast', async () => {
    const t = await user();
    const rs = await Promise.all(Array.from({ length: 5 }, () => chat(t, 'race', 'key-00000001')));
    expect(rs.filter((r) => r.status === 201 && !r.headers['idempotent-replay'])).toHaveLength(1);
    expect(rs.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(await rows()).toBe(1);
    expect(sent).toHaveLength(1);
  });
  it('5xx releases the claim so a retry runs; 4xx is stored and replays', async () => {
    const t = await user();
    broadcast = () => { throw new Error('boom'); };
    expect((await chat(t, 'retry me', 'key-00000001')).status).toBe(500);
    expect(await keys()).toBe(0);
    broadcast = (msg) => { sent.push(msg); };
    const ok = await chat(t, 'retry me', 'key-00000001');
    expect(ok.status).toBe(201);
    expect(ok.headers['idempotent-replay']).toBeUndefined();
    expect((await chat(t, 'shit', 'key-00000002')).status).toBe(422);
    const again = await chat(t, 'shit', 'key-00000002');
    expect(again.status).toBe(422);
    expect(again.headers['idempotent-replay']).toBe('true');
  });
  it('429 is not stored and does not consume the key', async () => {
    const t = await user();
    for (let i = 0; i < 5; i++) await chat(t, `m${i}`);
    const r = await chat(t, 'later', 'key-00000001');
    expect(r.status).toBe(429);
    expect(await keys()).toBe(0);
  });
  it('prediction repeat replays 201 instead of a duplicate 409', async () => {
    const t = await user();
    const body = { innings: 1, over: 0, bucket: '0-5' };
    expect((await post('predictions', t, body, 'pred-0000001')).status).toBe(201);
    const b = await post('predictions', t, body, 'pred-0000001');
    expect(b.status).toBe(201);
    expect(b.headers['idempotent-replay']).toBe('true');
    expect((await pool.query('SELECT count(*) FROM predictions')).rows[0].count).toBe('1');
  });
  it('cleanup deletes only rows older than 24 h', async () => {
    const t = await user();
    await chat(t, 'a', 'key-00000001');
    await chat(t, 'b', 'key-00000002');
    await pool.query("UPDATE idempotency_keys SET created_at = now() - interval '25 hours' WHERE key='key-00000001'");
    expect(await purgeOld()).toBe(1);
    expect((await pool.query('SELECT key FROM idempotency_keys')).rows).toEqual([{ key: 'key-00000002' }]);
  });
});

describe('rate limits', () => {
  it('429 carries retryAfterSec and Retry-After (chat, predictions)', async () => {
    const t = await user();
    for (let i = 0; i < 5; i++) await chat(t, `m${i}`);
    const r = await chat(t, 'm6');
    expect(r.status).toBe(429);
    expect(r.body.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(r.headers['retry-after']).toBe(String(r.body.retryAfterSec));
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await post('predictions', t, { bad: true })).status;
    expect(last).toBe(429);
  });
});
