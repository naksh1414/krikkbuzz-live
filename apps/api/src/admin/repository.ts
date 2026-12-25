import { pool } from '../db/pool.js';

export async function dbPing(): Promise<number> {
  const t = performance.now();
  await pool.query('SELECT 1');
  return Math.round((performance.now() - t) * 10) / 10;
}

export async function totals(): Promise<Record<string, number>> {
  const { rows } = await pool.query(
    `SELECT (SELECT COUNT(*) FROM users WHERE role='fan')::int AS fans,
            (SELECT COUNT(*) FROM users WHERE role='admin')::int AS admins,
            (SELECT COUNT(*) FROM balls)::int AS balls,
            (SELECT COUNT(*) FROM chat_messages)::int AS "chatMessages",
            (SELECT COUNT(*) FROM predictions)::int AS predictions,
            (SELECT COUNT(*) FROM summaries)::int AS summaries,
            (SELECT COUNT(*) FROM idempotency_keys)::int AS "idempotencyKeys"`);
  return rows[0];
}

export type LiveRow = {
  id: string; title: string; status: string; teamA: string | null; teamB: string | null;
  seq: number | null; cycle: number | null; innings: number | null; over: number | null; ballInOver: number | null;
  runs: number; wickets: number; archives: number;
};

// one row per live match: last ball via the (match_id, seq) primary key, score of its current innings
export async function liveMatches(): Promise<LiveRow[]> {
  const { rows } = await pool.query(
    `SELECT m.id, m.title, m.status, m.team_a AS "teamA", m.team_b AS "teamB",
            l.seq, l.cycle, l.innings, l.over, l.ball_in_over AS "ballInOver",
            COALESCE(s.runs, 0)::int AS runs, COALESCE(s.wickets, 0)::int AS wickets,
            (SELECT COUNT(*) FROM matches a WHERE a.id LIKE m.id || '-c%')::int AS archives
     FROM matches m
     LEFT JOIN LATERAL (SELECT seq, cycle, innings, over, ball_in_over FROM balls WHERE match_id=m.id ORDER BY seq DESC LIMIT 1) l ON true
     LEFT JOIN LATERAL (SELECT SUM(runs_bat + extras) AS runs, COUNT(*) FILTER (WHERE wicket) AS wickets
                        FROM balls WHERE match_id=m.id AND cycle=l.cycle AND innings=l.innings) s ON true
     WHERE m.status='live' ORDER BY m.id`);
  return rows;
}

export async function recentSignups(limit: number): Promise<{ id: number; email: string; role: string; at: string }[]> {
  const { rows } = await pool.query('SELECT id, email, role, created_at AS at FROM users ORDER BY id DESC LIMIT $1', [limit]);
  return rows;
}

export async function predictionsPerMinute(minutes: number): Promise<{ minute: string; n: number }[]> {
  const { rows } = await pool.query(
    `SELECT date_trunc('minute', created_at) AS minute, COUNT(*)::int AS n FROM predictions
     WHERE created_at > now() - make_interval(mins => $1) GROUP BY 1 ORDER BY 1 DESC`, [minutes]);
  return rows;
}
