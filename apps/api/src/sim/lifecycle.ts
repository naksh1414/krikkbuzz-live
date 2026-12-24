// End of a live match: archive the finished cycle as its own completed match, then start the next pair.
import type { PoolClient } from 'pg';
import { pool } from '../db/pool.js';
import { highlightsFromBalls } from '../ai/summary.js';
import { overData, templateOverSummary } from '../ai/overSummary.js';
import type { Ball } from '../matches/types.js';
import { NATIONS, squad, teamCode } from './squads.js';

type Q = { query: typeof pool.query };
export const KEEP_ARCHIVES = 6;
export const archiveId = (matchId: string, cycle: number) => `${matchId}-c${cycle}`;

export async function seedSquads(c: Q, id: string, a: string, b: string): Promise<void> {
  const rows = [['a', a], ['b', b]].flatMap(([t, n]) => squad(n!).map((p) => [t, p.order, p.name, p.role, p.captain] as const));
  await c.query(
    `INSERT INTO squad_players (match_id, team, batting_order, name, role, is_captain)
     SELECT $1, * FROM unnest($2::char[],$3::int[],$4::text[],$5::text[],$6::bool[]) ON CONFLICT DO NOTHING`,
    [id, ...[0, 1, 2, 3, 4].map((k) => rows.map((r) => r[k]))]);
}

// innings summaries plus a template line per over, stored as cycle 0; rows already there win
export async function writeTemplateSummaries(c: Q, id: string, balls: Ball[], a: string, b: string): Promise<void> {
  for (const inn of [1, 2] as const) {
    const ib = balls.filter((x) => x.innings === inn);
    if (!ib.length) continue;
    const h = highlightsFromBalls(ib);
    await c.query('INSERT INTO summaries (match_id, cycle, innings, text, highlights) VALUES ($1,0,$2,$3,$4) ON CONFLICT DO NOTHING', [id, inn, h.join(' '), JSON.stringify(h)]);
    for (const o of [...new Set(ib.map((x) => x.over))]) {
      const d = overData(ib, o, inn === 1 ? a : b);
      await c.query(
        `INSERT INTO over_summaries (match_id, cycle, innings, over, text, source, runs, wickets, score_runs, score_wickets, score_overs)
         VALUES ($1,0,$2,$3,$4,'template',$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
        [id, inn, o, templateOverSummary(d), d.runs, d.wickets, d.score.runs, d.score.wickets, d.score.overs]);
    }
  }
}

// one transaction, idempotent: a second call (retry after a crash, restart) finds the row and changes nothing
export async function archiveCycle(matchId: string, cycle: number, result: string): Promise<{ id: string; fresh: boolean }> {
  const id = archiveId(matchId, cycle);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const m = await c.query(
      `INSERT INTO matches (id, title, status, result, started_at, team_a, team_b, team_a_code, team_b_code, squad_from_cycle)
       SELECT $2, COALESCE(team_a,'Team A') || ' vs ' || COALESCE(team_b,'Team B') || ', T20', 'completed', $3, COALESCE(started_at, now()),
              team_a, team_b, team_a_code, team_b_code, 0
       FROM matches WHERE id=$1 ON CONFLICT DO NOTHING RETURNING team_a AS a, team_b AS b`, [matchId, id, result]);
    if (m.rowCount) await copyCycle(c, matchId, cycle, id, m.rows[0].a ?? 'Team A', m.rows[0].b ?? 'Team B', result);
    await c.query('COMMIT');
    return { id, fresh: m.rowCount === 1 };
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

async function copyCycle(c: PoolClient, from: string, cycle: number, id: string, a: string, b: string, result: string) {
  await c.query('UPDATE matches SET result=$2 WHERE id=$1', [from, result]); // shown during the result pause; the roll clears it
  await c.query(
    `INSERT INTO squad_players (match_id, team, batting_order, name, role, is_captain)
     SELECT $2, team, batting_order, name, role, is_captain FROM squad_players WHERE match_id=$1`, [from, id]);
  const { rows } = await c.query(
    `INSERT INTO balls (match_id, seq, cycle, innings, over, ball_in_over, legal, runs_bat, extras, extra_type, wicket, batter, bowler, commentary, non_striker)
     SELECT $2, row_number() OVER (ORDER BY seq), 0, innings, over, ball_in_over, legal, runs_bat, extras, extra_type, wicket, batter, bowler, commentary, non_striker
     FROM balls WHERE match_id=$1 AND cycle=$3
     RETURNING match_id AS "matchId", seq, cycle, innings, over, ball_in_over AS "ballInOver", legal, runs_bat AS "runsBat", extras,
       extra_type AS "extraType", wicket, batter, non_striker AS "nonStriker", bowler, commentary`,
    [from, id, cycle]);
  await c.query(
    `INSERT INTO over_summaries (match_id, cycle, innings, over, text, source, runs, wickets, score_runs, score_wickets, score_overs, created_at)
     SELECT $2, 0, innings, over, text, source, runs, wickets, score_runs, score_wickets, score_overs, created_at FROM over_summaries WHERE match_id=$1 AND cycle=$3`,
    [from, id, cycle]);
  await c.query('INSERT INTO summaries (match_id, cycle, innings, text, highlights) SELECT $2, 0, innings, text, highlights FROM summaries WHERE match_id=$1 AND cycle=$3', [from, id, cycle]);
  await writeTemplateSummaries(c, id, (rows as Ball[]).sort((x, y) => x.seq - y.seq), a, b);
  // housekeeping: newest KEEP_ARCHIVES of this live match only; the pattern never matches the seeded samples
  const old = (await c.query(
    `SELECT id FROM matches WHERE status='completed' AND id ~ ('^' || $1 || '-c[0-9]+$')
     ORDER BY substring(id from '-c([0-9]+)$')::int DESC OFFSET $2`, [from.replace(/[^a-z0-9-]/gi, ''), KEEP_ARCHIVES])).rows.map((r) => r.id);
  if (!old.length) return;
  for (const t of ['predictions', 'chat_messages', 'summaries', 'over_summaries', 'balls', 'squad_players']) await c.query(`DELETE FROM ${t} WHERE match_id = ANY($1)`, [old]);
  await c.query('DELETE FROM matches WHERE id = ANY($1)', [old]);
}

// rotate through the nations by cycle; the salt keeps the live matches on different pairs. Always a != b.
export function pairFor(matchId: string, cycle: number): [string, string] {
  const k = cycle + [...matchId].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 0); // string hash: demo and the live ids land on distinct offsets
  const n = NATIONS.length;
  return [NATIONS[k % n]!, NATIONS[(k + 1 + (Math.floor(k / n) % (n - 1))) % n]!];
}

// next match on the same live id: new teams, title and squads in one transaction; same result when re-run
export async function rollMatch(matchId: string, cycle: number): Promise<void> {
  const [a, b] = pairFor(matchId, cycle);
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(
      `UPDATE matches SET team_a=$2, team_b=$3, team_a_code=$4, team_b_code=$5, title=$6, result=NULL, started_at=now() WHERE id=$1`,
      [matchId, a, b, teamCode(a), teamCode(b), `${a} vs ${b}, T20`]);
    await c.query('DELETE FROM squad_players WHERE match_id=$1', [matchId]);
    await seedSquads(c, matchId, a, b);
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
