import { pool } from '../db/pool.js';

export const matchExists = async (id: string): Promise<boolean> =>
  (await pool.query('SELECT 1 FROM matches WHERE id=$1', [id])).rowCount === 1;

export const matchEnded = async (id: string): Promise<boolean> =>
  (await pool.query("SELECT 1 FROM matches WHERE id=$1 AND status<>'live'", [id])).rowCount === 1;

export type MatchRow = {
  id: string; title: string; status: string; result: string | null; startedAt: string | null;
  teamA: string | null; teamB: string | null; teamACode: string | null; teamBCode: string | null; squadFromCycle: number;
};

export async function getMatch(id: string): Promise<MatchRow | null> {
  const { rows } = await pool.query(
    `SELECT id, title, status, result, started_at AS "startedAt", team_a AS "teamA", team_b AS "teamB",
            team_a_code AS "teamACode", team_b_code AS "teamBCode", COALESCE(squad_from_cycle, 0) AS "squadFromCycle"
     FROM matches WHERE id=$1`, [id]);
  return rows[0] ?? null;
}

export async function getSquads(id: string): Promise<{ team: 'a' | 'b'; order: number; name: string; role: string; captain: boolean }[]> {
  const { rows } = await pool.query(
    'SELECT team, batting_order AS "order", name, role, is_captain AS captain FROM squad_players WHERE match_id=$1 ORDER BY team, batting_order', [id]);
  return rows;
}
