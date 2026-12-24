import { pool } from '../db/pool.js';

export type KeyRow = { method: string; path: string; request_hash: string; status_code: number | null; response: unknown };

/** true when this request now owns the key */
export async function claim(userId: number, key: string, method: string, path: string, hash: string): Promise<boolean> {
  const r = await pool.query(
    'INSERT INTO idempotency_keys (user_id, key, method, path, request_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
    [userId, key, method, path, hash]);
  return r.rowCount === 1;
}

export async function find(userId: number, key: string): Promise<KeyRow | undefined> {
  const r = await pool.query('SELECT method, path, request_hash, status_code, response FROM idempotency_keys WHERE user_id=$1 AND key=$2', [userId, key]);
  return r.rows[0];
}

export async function save(userId: number, key: string, status: number, body: unknown): Promise<void> {
  await pool.query('UPDATE idempotency_keys SET status_code=$3, response=$4 WHERE user_id=$1 AND key=$2', [userId, key, status, JSON.stringify(body ?? null)]);
}

export async function release(userId: number, key: string): Promise<void> {
  await pool.query('DELETE FROM idempotency_keys WHERE user_id=$1 AND key=$2', [userId, key]);
}

export async function purgeOld(): Promise<number> {
  return (await pool.query("DELETE FROM idempotency_keys WHERE created_at < now() - interval '24 hours'")).rowCount ?? 0;
}
