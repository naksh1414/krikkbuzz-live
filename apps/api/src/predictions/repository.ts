import { pool } from '../db/pool.js';
import type { Bucket } from './scoring.js';

export type Prediction = { matchId: string; cycle: number; innings: 1 | 2; over: number; bucket: Bucket; points: number | null };
export type LeaderRow = { userId: number; name: string; points: number };
export type InsertResult = 'ok' | 'locked' | 'duplicate' | 'no_match';

export async function insertPrediction(
  userId: number, matchId: string, innings: number, over: number, bucket: Bucket,
): Promise<{ result: InsertResult; prediction?: Prediction }> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    // FOR SHARE conflicts with appendBall's FOR UPDATE: an in-flight first ball finishes before our
    // lock check runs, and the next statement takes a fresh snapshot that sees it
    const m = await c.query('SELECT 1 FROM matches WHERE id=$1 FOR SHARE', [matchId]);
    if (!m.rowCount) { await c.query('ROLLBACK'); return { result: 'no_match' }; }
    const r = await c.query(
      `WITH cur AS (SELECT COALESCE(MAX(cycle),0) AS cycle FROM balls WHERE match_id=$2)
       INSERT INTO predictions (user_id, match_id, cycle, innings, over, bucket)
       SELECT $1, $2, cur.cycle, $3, $4, $5 FROM cur
       WHERE NOT EXISTS (SELECT 1 FROM balls b WHERE b.match_id=$2 AND b.cycle=cur.cycle
         AND (b.innings, b.over) >= ($3::int, $4::int)) -- started or past
       RETURNING match_id AS "matchId", cycle, innings, over, bucket, points`,
      [userId, matchId, innings, over, bucket],
    );
    await c.query('COMMIT');
    return r.rowCount ? { result: 'ok', prediction: r.rows[0] } : { result: 'locked' };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    if ((e as { code?: string }).code === '23505') return { result: 'duplicate' };
    throw e;
  } finally {
    c.release();
  }
}

export async function overRuns(matchId: string, cycle: number, innings: number, over: number): Promise<number> {
  const r = await pool.query(
    `SELECT COALESCE(SUM(runs_bat + extras),0)::int AS runs FROM balls
     WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4`, [matchId, cycle, innings, over]);
  return r.rows[0].runs;
}

export async function unsettled(matchId: string, cycle: number, innings: number, over: number) {
  const r = await pool.query<{ userId: number; bucket: Bucket }>(
    `SELECT user_id AS "userId", bucket FROM predictions
     WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4 AND points IS NULL`, [matchId, cycle, innings, over]);
  return r.rows;
}

export async function writePoints(matchId: string, cycle: number, innings: number, over: number, rows: { userId: number; points: number }[]) {
  await pool.query(
    `UPDATE predictions p SET points = v.pts
     FROM unnest($5::int[], $6::int[]) AS v(uid, pts)
     WHERE p.user_id=v.uid AND p.match_id=$1 AND p.cycle=$2 AND p.innings=$3 AND p.over=$4 AND p.points IS NULL`,
    [matchId, cycle, innings, over, rows.map((r) => r.userId), rows.map((r) => r.points)]);
}

export async function leaderboard(matchId: string): Promise<LeaderRow[]> {
  const r = await pool.query(
    `SELECT u.id AS "userId", u.name, COALESCE(SUM(p.points),0)::int AS points
     FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.match_id=$1
     GROUP BY u.id, u.name ORDER BY points DESC, u.name`, [matchId]);
  return r.rows;
}
