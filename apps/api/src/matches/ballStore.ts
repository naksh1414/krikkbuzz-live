import { EventEmitter } from 'node:events';
import { pool } from '../db/pool.js';
import type { Ball } from './types.js';

export const ballEvents = new EventEmitter();

const COLS = `match_id AS "matchId", seq, cycle, innings, over, ball_in_over AS "ballInOver", legal,
  runs_bat AS "runsBat", extras, extra_type AS "extraType", wicket, batter, non_striker AS "nonStriker", bowler, commentary`;

export async function appendBall(matchId: string, b: Omit<Ball, 'seq' | 'matchId' | 'commentary' | 'nonStriker'> & { nonStriker?: string | null }): Promise<Ball> {
  const c = await pool.connect();
  let ball: Ball;
  try {
    await c.query('BEGIN');
    await c.query('SELECT 1 FROM matches WHERE id=$1 FOR UPDATE', [matchId]); // serialises seq allocation
    const { rows } = await c.query(
      `INSERT INTO balls (match_id, seq, cycle, innings, over, ball_in_over, legal, runs_bat, extras, extra_type, wicket, batter, bowler, non_striker)
       VALUES ($1, (SELECT COALESCE(MAX(seq),0)+1 FROM balls WHERE match_id=$1), $2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING ${COLS}`,
      [matchId, b.cycle, b.innings, b.over, b.ballInOver, b.legal, b.runsBat, b.extras, b.extraType, b.wicket, b.batter, b.bowler, b.nonStriker ?? null],
    );
    ball = rows[0];
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  try { ballEvents.emit('ball', ball); } // after commit; a throwing listener must not reject a committed append
  catch (e) { console.error('ball listener failed', e); }
  return ball;
}

export async function ballsSince(matchId: string, since: number): Promise<Ball[]> {
  const { rows } = await pool.query(`SELECT ${COLS} FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq`, [matchId, since]);
  return rows;
}

// last ball plus wickets so far in its innings; lets the simulator resume after restart
export async function latestState(matchId: string): Promise<{ last: Ball; wickets: number } | null> {
  const { rows } = await pool.query(`SELECT ${COLS} FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1`, [matchId]);
  const last: Ball | undefined = rows[0];
  if (!last) return null;
  const w = await pool.query(
    'SELECT COUNT(*)::int AS n FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND wicket',
    [matchId, last.cycle, last.innings],
  );
  return { last, wickets: w.rows[0].n };
}

export async function ballsOfInnings(matchId: string, cycle: number, innings: number): Promise<Ball[]> {
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 ORDER BY seq`, [matchId, cycle, innings]);
  return rows;
}

export async function ballsOfCycle(matchId: string, cycle: number): Promise<Ball[]> {
  const { rows } = await pool.query(`SELECT ${COLS} FROM balls WHERE match_id=$1 AND cycle=$2 ORDER BY seq`, [matchId, cycle]);
  return rows;
}
