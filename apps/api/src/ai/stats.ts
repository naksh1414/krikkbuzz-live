import { pool } from '../db/pool.js';
import { ballsOfInnings, latestState } from '../matches/ballStore.js';
import { scorecard } from '../matches/scorecard.js';

export type Stats = {
  scope: string;
  score: ReturnType<typeof scorecard> & { innings: number };
  inningsScores: (ReturnType<typeof scorecard> & { innings: number })[];
  wicketsFallen: number;
  topScorer: { name: string; runs: number } | null;
  topWicketTaker: { name: string; wickets: number } | null;
  batters: { name: string; runs: number; balls: number; fours: number; sixes: number }[];
  bowlers: { name: string; wickets: number; runs: number; overs: string }[];
  extras: number;
  totalFours: number;
  totalSixes: number;
};

// stats cover the current cycle (the match now in progress); every figure comes from stored balls
// `scope` limits the batting/bowling aggregates to one innings (used by summaries)
export async function buildStats(matchId: string, scope?: { cycle: number; innings: number }): Promise<Stats> {
  const cur = scope ? null : await latestState(matchId);
  const cycle = scope?.cycle ?? cur?.last.cycle ?? 0;
  const innings = scope?.innings ?? cur?.last.innings ?? 1;
  const args = [matchId, cycle, scope?.innings ?? null];
  const [score, perInnings, bat, bowl, ex] = await Promise.all([
    ballsOfInnings(matchId, cycle, innings).then(scorecard),
    Promise.all((scope ? [scope.innings] : [1, 2]).map(async (i) => ({ innings: i, ...scorecard(await ballsOfInnings(matchId, cycle, i)) }))),
    pool.query(
      `SELECT batter AS name, SUM(runs_bat)::int AS runs,
              COUNT(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide')::int AS balls,
              COUNT(*) FILTER (WHERE runs_bat=4)::int AS fours, COUNT(*) FILTER (WHERE runs_bat=6)::int AS sixes
       FROM balls WHERE match_id=$1 AND cycle=$2 AND ($3::int IS NULL OR innings=$3) GROUP BY batter ORDER BY runs DESC, name`, args),
    pool.query(
      `SELECT bowler AS name, COUNT(*) FILTER (WHERE wicket)::int AS wickets,
              SUM(runs_bat + CASE WHEN extra_type IN ('wide','noball') THEN extras ELSE 0 END)::int AS runs,
              COUNT(*) FILTER (WHERE legal)::int AS legal
       FROM balls WHERE match_id=$1 AND cycle=$2 AND ($3::int IS NULL OR innings=$3) GROUP BY bowler ORDER BY wickets DESC, runs, name`, args),
    pool.query('SELECT COALESCE(SUM(extras),0)::int AS n FROM balls WHERE match_id=$1 AND cycle=$2 AND ($3::int IS NULL OR innings=$3)', args),
  ]);
  const bowlers = bowl.rows.map((b) => ({ name: b.name, wickets: b.wickets, runs: b.runs, overs: `${Math.floor(b.legal / 6)}.${b.legal % 6}` }));
  const inningsScores = perInnings.filter((i) => i.legalBalls > 0);
  return {
    scope: scope ? `cycle ${cycle}, innings ${innings} only` : `current cycle ${cycle}, both innings (labelled by innings number)`,
    score: { ...score, innings },
    topScorer: bat.rows[0] ? { name: bat.rows[0].name, runs: bat.rows[0].runs } : null,
    topWicketTaker: bowlers[0] && bowlers[0].wickets > 0 ? { name: bowlers[0].name, wickets: bowlers[0].wickets } : null,
    inningsScores,
    wicketsFallen: inningsScores.reduce((n, i) => n + i.wickets, 0),
    batters: bat.rows.slice(0, 3),
    bowlers: bowlers.slice(0, 3),
    extras: ex.rows[0].n,
    totalFours: bat.rows.reduce((n, b) => n + b.fours, 0),
    totalSixes: bat.rows.reduce((n, b) => n + b.sixes, 0),
  };
}
