import { pool } from '../db/pool.js';
import { targetCycle, type Bucket } from './scoring.js';

export type Prediction = { matchId: string; cycle: number; innings: 1 | 2; over: number; bucket: Bucket; points: number | null };
export type LeaderRow = { userId: number; name: string; points: number };
export type InsertResult = 'ok' | 'locked' | 'duplicate' | 'no_match';

export async function insertPrediction(
  userId: number, matchId: string, innings: 1 | 2, over: number, bucket: Bucket,
): Promise<{ result: InsertResult; prediction?: Prediction }> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    // FOR SHARE conflicts with appendBall's FOR UPDATE: an in-flight first ball finishes before our
    // lock check runs, and the next statement takes a fresh snapshot that sees it
    const m = await c.query('SELECT 1 FROM matches WHERE id=$1 FOR SHARE', [matchId]);
    if (!m.rowCount) { await c.query('ROLLBACK'); return { result: 'no_match' }; }
    const cur = await c.query(
      `SELECT cycle, innings, over, legal, runs_bat AS "runsBat", extras, wicket FROM balls
       WHERE match_id=$1 AND cycle=(SELECT cycle FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1) ORDER BY seq`, [matchId]);
    const cycle = targetCycle(cur.rows, innings, over);
    if (cycle === null) { await c.query('ROLLBACK'); return { result: 'locked' }; }
    const r = await c.query(
      `INSERT INTO predictions (user_id, match_id, cycle, innings, over, bucket) VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING match_id AS "matchId", cycle, innings, over, bucket, points`,
      [userId, matchId, cycle, innings, over, bucket],
    );
    await c.query('COMMIT');
    return { result: 'ok', prediction: r.rows[0] };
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

// overs of a cycle that still hold unsettled predictions, and whether any ball was bowled in them
export async function unsettledOvers(matchId: string, cycle: number): Promise<{ innings: number; over: number; bowled: boolean }[]> {
  const r = await pool.query(
    `SELECT DISTINCT p.innings, p.over, EXISTS (SELECT 1 FROM balls b WHERE b.match_id=p.match_id AND b.cycle=p.cycle AND b.innings=p.innings AND b.over=p.over) AS bowled
     FROM predictions p WHERE p.match_id=$1 AND p.cycle=$2 AND p.points IS NULL ORDER BY 1, 2`, [matchId, cycle]);
  return r.rows;
}

export async function leaderboard(matchId: string): Promise<LeaderRow[]> {
  const r = await pool.query(
    `SELECT u.id AS "userId", u.name, COALESCE(SUM(p.points),0)::int AS points
     FROM predictions p JOIN users u ON u.id=p.user_id WHERE p.match_id=$1
     GROUP BY u.id, u.name ORDER BY points DESC, u.name`, [matchId]);
  return r.rows;
}
