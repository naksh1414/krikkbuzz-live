import { z } from 'zod';
import { pool } from '../db/pool.js';
import { ballEvents } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
import { numbersGrounded } from './grounding.js';
import { bump } from './metrics.js';
import type { LLMProvider } from './provider.js';
import { scorecard } from '../matches/scorecard.js';
import { buildStats, type Stats } from './stats.js';

const SYSTEM =
  'You summarise one finished cricket innings from the STATS JSON. Reply with JSON only: {"highlights":[a,b,c]} ' +
  'with exactly three short plain sentences. Use only facts in STATS; write numbers as digits and never mention a number not in STATS.';
const shape = z.object({ highlights: z.array(z.string().trim().min(1).max(200)).length(3) });

export const templateHighlights = (s: Stats): string[] => [
  `Innings total: ${s.score.runs}/${s.score.wickets} in ${s.score.overs} overs (run rate ${s.score.runRate}).`,
  s.topScorer ? `${s.topScorer.name} top scored with ${s.topScorer.runs}.` : 'No top scorer recorded.',
  s.topWicketTaker ? `${s.topWicketTaker.name} took ${s.topWicketTaker.wickets} wickets.` : `Extras conceded: ${s.extras}.`,
];

// same three lines from one innings of stored balls, no db; used to seed finished sample matches
export function highlightsFromBalls(balls: Ball[]): string[] {
  const sc = scorecard(balls);
  const bat = new Map<string, number>(), wk = new Map<string, number>();
  for (const b of balls) {
    bat.set(b.batter, (bat.get(b.batter) ?? 0) + b.runsBat);
    if (b.wicket) wk.set(b.bowler, (wk.get(b.bowler) ?? 0) + 1);
  }
  const top = [...bat].sort((a, b) => b[1] - a[1])[0];
  const best = [...wk].sort((a, b) => b[1] - a[1])[0];
  return templateHighlights({
    score: sc, extras: balls.reduce((n, b) => n + b.extras, 0),
    topScorer: top ? { name: top[0], runs: top[1] } : null,
    topWicketTaker: best ? { name: best[0], wickets: best[1] } : null,
  } as Stats);
}

async function highlights(llm: LLMProvider, stats: Stats, timeoutMs: number): Promise<string[]> {
  try {
    const raw = await llm.complete({ system: SYSTEM, user: `STATS:\n${JSON.stringify(stats)}`, json: true, timeoutMs, priority: 'summary' });
    const h = shape.parse(JSON.parse(raw)).highlights;
    if (h.every((x) => numbersGrounded(x, stats))) return h;
    bump('grounding.summary');
    return templateHighlights(stats);
  } catch {
    bump('fallback.summary');
    return templateHighlights(stats);
  }
}

async function endsInnings(b: Ball): Promise<boolean> {
  if (b.legal && b.ballInOver === 6 && b.over === 19) return true;
  if (!b.wicket) return false;
  const r = await pool.query(
    'SELECT COUNT(*)::int AS n FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND wicket', [b.matchId, b.cycle, b.innings]);
  return r.rows[0].n >= 10;
}

// off the feed path: runs after the ball is committed and broadcast; returns unsubscribe
export function startSummaries(llm: LLMProvider, out?: Broadcaster, timeoutMs = 5000): () => void {
  const onBall = (b: Ball) => {
    void (async () => {
      try {
        if (!(await endsInnings(b))) return;
        const stats = await buildStats(b.matchId, { cycle: b.cycle, innings: b.innings });
        const h = await highlights(llm, stats, timeoutMs);
        const ins = await pool.query(
          `INSERT INTO summaries (match_id, cycle, innings, text, highlights) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT DO NOTHING`, [b.matchId, b.cycle, b.innings, h.join(' '), JSON.stringify(h)]);
        if (ins.rowCount) out?.broadcast(b.matchId, { type: 'summary', cycle: b.cycle, innings: b.innings, highlights: h });
      } catch (e) {
        console.error('summary failed', e);
      }
    })();
  };
  ballEvents.on('ball', onBall);
  return () => { ballEvents.off('ball', onBall); };
}
