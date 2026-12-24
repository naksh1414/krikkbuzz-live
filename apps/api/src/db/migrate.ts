import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pool } from './pool.js';
import { playMatch } from '../sim/history.js';
import { inferNonStrikers } from '../sim/outcomes.js';
import { highlightsFromBalls } from '../ai/summary.js';
import { overData, templateOverSummary } from '../ai/overSummary.js';
import type { Ball } from '../matches/types.js';
import { LIVE } from '../sim/live.js';
import { LEGACY, squad, teamCode } from '../sim/squads.js';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

const DESK = 'Krikbuzz Desk';
const SAMPLE_NEWS: [string, string, number][] = [
  ['Openers set up a commanding start in the powerplay', 'A brisk opening stand put the chasing side ahead of the required rate before the first change of bowling.', 2],
  ['Spinners tighten the screws in the middle overs', 'Three quiet overs in a row from the slow bowlers dried up the boundaries and forced a mistimed shot.', 5],
  ['Late-order cameo lifts total past 180', 'A quick-fire finish added 42 off the last four overs to turn a par score into a challenging one.', 9],
  ['Pace attack strikes early with the new ball', 'Two wickets inside the first three overs left the batting side rebuilding from the outset.', 14],
  ['Captain praises fielding unit after sharp catching display', 'Three clean catches and a direct-hit run-out changed the momentum of the contest.', 21],
  ['Pitch report: slow surface expected to assist turn', 'Groundstaff left some grass on, but the surface is likely to grip and slow down as the day goes on.', 27],
  ['Squad update: all-rounder declared fit for the next fixture', 'The medical team cleared the all-rounder after a minor niggle, adding balance to the playing eleven.', 36],
  ['Young batter earns player-of-the-match honours', 'A composed half-century under pressure anchored the innings and set up a comfortable finish.', 46],
];

// id, title, team1 (bats first), team2, days ago
const PAST: [string, string, string, string, number][] = [
  ['ind-aus-1', 'India vs Australia, 3rd T20I', 'India', 'Australia', 3],
  ['eng-sa-2', 'England vs South Africa, 1st T20I', 'England', 'South Africa', 7],
  ['pak-nz-3', 'Pakistan vs New Zealand, 2nd T20I', 'Pakistan', 'New Zealand', 11],
  ['ind-sl-4', 'India vs Sri Lanka, 5th T20I', 'India', 'Sri Lanka', 15],
  ['aus-eng-5', 'Australia vs England, 4th T20I', 'Australia', 'England', 20],
];

// bump when the sample matches must be rebuilt (new squads, new results); only the PAST ids are touched
const SEED_VERSION = '4';

async function seedSquads(c: { query: typeof pool.query }, id: string, a: string, b: string): Promise<void> {
  const rows = [['a', a], ['b', b]].flatMap(([t, n]) => squad(n!).map((p) => [t, p.order, p.name, p.role, p.captain] as const));
  await c.query(
    `INSERT INTO squad_players (match_id, team, batting_order, name, role, is_captain)
     SELECT $1, * FROM unnest($2::char[],$3::int[],$4::text[],$5::text[],$6::bool[]) ON CONFLICT DO NOTHING`,
    [id, ...[0, 1, 2, 3, 4].map((k) => rows.map((r) => r[k]))]);
}

async function seedPast(): Promise<void> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const seen = await c.query("SELECT value FROM app_meta WHERE key='seed_version'");
    if (seen.rows[0]?.value !== SEED_VERSION) {
      const ids = PAST.map((p) => p[0]);
      for (const t of ['predictions', 'chat_messages', 'summaries', 'over_summaries', 'balls', 'squad_players']) await c.query(`DELETE FROM ${t} WHERE match_id = ANY($1)`, [ids]);
      await c.query('DELETE FROM matches WHERE id = ANY($1)', [ids]);
      await c.query("INSERT INTO app_meta VALUES ('seed_version',$1) ON CONFLICT (key) DO UPDATE SET value=$1", [SEED_VERSION]);
    }
    for (const [i, [id, title, t1, t2, days]] of PAST.entries()) {
      const m = await c.query(
        `INSERT INTO matches (id, title, status, result, started_at, team_a, team_b, team_a_code, team_b_code, squad_from_cycle)
         VALUES ($1,$2,'completed',$3, now() - make_interval(days => $4), $5,$6,$7,$8, 0) ON CONFLICT DO NOTHING`,
        [id, title, null, days, t1, t2, teamCode(t1), teamCode(t2)],
      );
      if (!m.rowCount) continue;
      await seedSquads(c, id, t1, t2);
      const { balls, result } = playMatch(i + 1, t1, t2);
      await c.query('UPDATE matches SET result=$2 WHERE id=$1', [id, result]);
      const v = balls.map((b, n) => [id, n + 1, b.cycle, b.innings, b.over, b.ballInOver, b.legal, b.runsBat, b.extras, b.extraType, b.wicket, b.batter, b.bowler, b.nonStriker]);
      await c.query(
        `INSERT INTO balls (match_id, seq, cycle, innings, over, ball_in_over, legal, runs_bat, extras, extra_type, wicket, batter, bowler, non_striker)
         SELECT * FROM unnest($1::text[],$2::int[],$3::int[],$4::int[],$5::int[],$6::int[],$7::bool[],$8::int[],$9::int[],$10::text[],$11::bool[],$12::text[],$13::text[],$14::text[])`,
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((k) => v.map((r) => r[k])),
      );
      for (const inn of [1, 2] as const) { // innings summary, then template line for every over, no LLM
        const ib = balls.filter((b) => b.innings === inn) as Ball[];
        const h = highlightsFromBalls(ib);
        await c.query("INSERT INTO summaries (match_id, cycle, innings, text, highlights) VALUES ($1,0,$2,$3,$4)", [id, inn, h.join(' '), JSON.stringify(h)]);
        for (const o of [...new Set(ib.map((b) => b.over))]) {
          const d = overData(ib, o, inn === 1 ? t1 : t2);
          await c.query(
            `INSERT INTO over_summaries (match_id, cycle, innings, over, text, source, runs, wickets, score_runs, score_wickets, score_overs)
             VALUES ($1,0,$2,$3,$4,'template',$5,$6,$7,$8,$9)`,
            [id, inn, o, templateOverSummary(d), d.runs, d.wickets, d.score.runs, d.score.wickets, d.score.overs]);
        }
      }
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

// fills non_striker on rows written before it existed; only touches innings that still have NULLs
async function backfillNonStrikers(): Promise<void> {
  const todo = await pool.query('SELECT DISTINCT match_id, cycle, innings FROM balls WHERE non_striker IS NULL');
  for (const t of todo.rows) {
    const { rows } = await pool.query(
      'SELECT seq, batter, wicket FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 ORDER BY seq', [t.match_id, t.cycle, t.innings]);
    const squadOrder = (await pool.query("SELECT name FROM squad_players WHERE match_id=$1 AND team=$2 ORDER BY batting_order", [t.match_id, t.innings === 1 ? 'a' : 'b'])).rows.map((r) => r.name);
    const legacy = (t.innings === 1 ? LEGACY.a : LEGACY.b).batters; // rows stored before squads use the old shared lineup
    const non = inferNonStrikers(squadOrder.includes(rows[0]?.batter) ? squadOrder : legacy, rows.map((r) => r.batter), rows.map((r) => r.wicket));
    const hit = rows.map((r, i) => [r.seq, non[i]] as const).filter(([, n]) => n);
    if (!hit.length) continue;
    await pool.query(
      'UPDATE balls b SET non_striker=u.n FROM unnest($2::int[], $3::text[]) AS u(s, n) WHERE b.match_id=$1 AND b.seq=u.s',
      [t.match_id, hit.map((h) => h[0]), hit.map((h) => h[1])]);
  }
}

export async function migrate(): Promise<void> {
  await pool.query(schema);
  await pool.query(
    "INSERT INTO matches (id, title, status) VALUES ('demo', 'Demo T20', 'live') ON CONFLICT DO NOTHING",
  );
  // demo keeps its stored balls: squads start the cycle after the last one played
  await pool.query(
    "UPDATE matches SET team_a='India', team_b='Australia', team_a_code='IND', team_b_code='AUS', squad_from_cycle=(SELECT COALESCE(MAX(cycle)+1,0) FROM balls WHERE match_id='demo') WHERE id='demo' AND squad_from_cycle IS NULL");
  await seedSquads(pool, 'demo', 'India', 'Australia');
  for (const l of LIVE) { // never touches balls; a row already there is left alone
    await pool.query(
      `INSERT INTO matches (id, title, status, started_at, team_a, team_b, team_a_code, team_b_code, squad_from_cycle)
       VALUES ($1,$2,'live', now() - make_interval(mins => $3), $4,$5,$6,$7, 0) ON CONFLICT DO NOTHING`,
      [l.id, l.title, l.minsAgo, l.a, l.b, teamCode(l.a), teamCode(l.b)]);
    await seedSquads(pool, l.id, l.a, l.b);
  }
  await seedPast();
  await backfillNonStrikers();
  if (!(await pool.query('SELECT 1 FROM news_items LIMIT 1')).rowCount) {
    for (const [title, summary, hoursAgo] of SAMPLE_NEWS) {
      await pool.query(
        "INSERT INTO news_items (title, summary, url, source, published_at) VALUES ($1, $2, '#', $3, now() - make_interval(hours => $4))",
        [title, summary, DESK, hoursAgo],
      );
    }
  }
  const hash = await bcrypt.hash(config.adminPassword, 10);
  await pool.query(
    "INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin') ON CONFLICT (email) DO NOTHING",
    [config.adminEmail.toLowerCase(), hash],
  );
}
