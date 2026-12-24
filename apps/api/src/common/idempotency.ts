import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import * as repo from './idempotencyRepository.js';

const KEY = /^[A-Za-z0-9_-]{8,64}$/;

// after requireAuth. Claims the key before the handler runs, so a repeat never re-runs side effects.
// 2xx/4xx results replay; 5xx and 429 release the claim so a retry can run.
export const idempotent: RequestHandler = async (q, r, next) => {
  const key = q.get('Idempotency-Key');
  if (key === undefined) return next();
  if (!KEY.test(key)) return void r.status(400).json({ error: 'invalid idempotency key' });
  const uid = q.user!.id;
  const path = q.baseUrl + q.path;
  const hash = createHash('sha256').update(JSON.stringify(q.body ?? null)).digest('hex');
  if (!(await repo.claim(uid, key, q.method, path, hash))) {
    const row = await repo.find(uid, key);
    if (row && (row.method !== q.method || row.path !== path || row.request_hash !== hash)) {
      return void r.status(422).json({ error: 'idempotency key reused with a different request' });
    }
    // missing row: the owner just released it; the client retries
    if (!row || row.status_code === null) return void r.set('Retry-After', '1').status(409).json({ error: 'request in progress' });
    return void r.set('Idempotent-Replay', 'true').status(row.status_code).json(row.response);
  }
  const send = r.json.bind(r);
  r.json = ((body: unknown) => {
    const s = r.statusCode;
    const done = s < 500 && s !== 429 ? repo.save(uid, key, s, body) : repo.release(uid, key);
    // store before sending, so a repeat after this response always replays
    done.catch(() => repo.release(uid, key)).catch(() => {}).finally(() => send(body));
    return r;
  }) as typeof r.json;
  next();
};

export function startIdempotencyCleanup(): () => void {
  const run = () => void repo.purgeOld().catch((e) => console.error('idempotency cleanup failed', e));
  run();
  const t = setInterval(run, 3_600_000);
  t.unref();
  return () => clearInterval(t);
}
