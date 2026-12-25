import { pool } from '../db/pool.js';
import { ballEvents, ballsOfInnings } from '../matches/ballStore.js';
import { scorecard } from '../matches/scorecard.js';
import { getMatch } from '../matches/repository.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
import { numbersGrounded } from './grounding.js';
import { bump } from './metrics.js';
import type { LLMProvider } from './provider.js';

const SYSTEM =
  'You are an energetic cricket commentator. Summarise the over described by the JSON in at most 2 sentences and 45 words. ' +
  'Use only facts in the JSON; write numbers as digits and never mention a number that is not in it. Plain text only. ' +
  'over is 1-based (over 7 is the seventh over).';

export type OverData = {
  over: number; // 0-based, as stored
  team: string | null; bowler: string; runs: number; wickets: number; dismissed: string[];
  fours: number; sixes: number; extras: number; dots: number;
  scorers: { name: string; runs: number }[];
  boundaries: { name: string; fours: number; sixes: number }[];
  score: { runs: number; wickets: number; overs: string }; runRate: number;
};

// balls = one innings in order; over = 0-based index
export function overData(balls: Ball[], over: number, team: string | null): OverData {
  const mine = balls.filter((b) => b.over === over);
  const by = new Map<string, { runs: number; fours: number; sixes: number }>();
  for (const b of mine) {
    const p = by.get(b.batter) ?? { runs: 0, fours: 0, sixes: 0 };
    p.runs += b.runsBat; p.fours += b.runsBat === 4 ? 1 : 0; p.sixes += b.runsBat === 6 ? 1 : 0;
    by.set(b.batter, p);
  }
  const { runs, wickets, overs, runRate } = scorecard(balls.filter((b) => b.over <= over));
  return {
    over, team, bowler: mine[0]!.bowler,
    runs: mine.reduce((s, b) => s + b.runsBat + b.extras, 0),
    wickets: mine.filter((b) => b.wicket).length, dismissed: mine.filter((b) => b.wicket).map((b) => b.batter),
    fours: mine.filter((b) => b.runsBat === 4).length, sixes: mine.filter((b) => b.runsBat === 6).length,
    extras: mine.reduce((s, b) => s + b.extras, 0),
    dots: mine.filter((b) => b.legal && b.runsBat + b.extras === 0).length,
    scorers: [...by].filter(([, p]) => p.runs).map(([name, p]) => ({ name, runs: p.runs })),
    boundaries: [...by].filter(([, p]) => p.fours || p.sixes).map(([name, p]) => ({ name, fours: p.fours, sixes: p.sixes })),
    score: { runs, wickets, overs }, runRate,
  };
}

const n = (k: number, one: string, word: string) => (k === 1 ? one : `${k} ${word}s`);

export function templateOverSummary(d: OverData): string {
  const head = `End of over ${d.over + 1}: ${d.runs ? n(d.runs, '1 run', 'run') : 'a maiden'}${d.wickets ? ` and ${n(d.wickets, 'a wicket', 'wicket')}` : ''} ${d.runs ? 'off' : 'from'} ${d.bowler}.`;
  const hits = d.boundaries.map((b) => `${b.name} hit ${[b.fours && n(b.fours, 'a four', 'four'), b.sixes && n(b.sixes, 'a six', 'six')].filter(Boolean).join(' and ')}`).join(', ');
  const score = `${d.score.runs}/${d.score.wickets}`;
  const tail = d.team ? `${d.team} are ${score}.` : `Score ${score}.`;
  return `${head} ${hits ? `${hits}; ` : ''}${tail}`;
}

async function generate(llm: LLMProvider, d: OverData, timeoutMs: number, matchId: string): Promise<{ text: string; source: 'ai' | 'template' }> {
  const fallback = { text: templateOverSummary(d), source: 'template' as const };
  const shown = { ...d, over: d.over + 1 }; // prose uses 1-based overs
  let timer: NodeJS.Timeout | undefined;
  try {
    const raw = await Promise.race([
      llm.complete({ system: SYSTEM, user: JSON.stringify(shown), timeoutMs, priority: matchId === 'demo' ? 'summary' : 'live' }),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('llm timeout')), timeoutMs); }),
    ]);
    const text = raw.trim().replace(/\s+/g, ' ');
    if (text && text.split(' ').length <= 45 && numbersGrounded(text, shown)) return { text, source: 'ai' };
    bump('grounding.overSummary');
    return fallback;
  } catch {
    bump('fallback.overSummary');
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

const teamOf = async (matchId: string, innings: number) => {
  const m = await getMatch(matchId);
  return (innings === 1 ? m?.teamA : m?.teamB) ?? null;
};

// stores once per (match, cycle, innings, over); broadcasts only the first time
export async function summariseOver(llm: LLMProvider, out: Broadcaster | undefined, matchId: string, cycle: number, innings: number, over: number, timeoutMs = 4000): Promise<void> {
  const key = [matchId, cycle, innings, over];
  if ((await pool.query('SELECT 1 FROM over_summaries WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4', key)).rowCount) return;
  const balls = await ballsOfInnings(matchId, cycle, innings);
  if (!balls.some((b) => b.over === over)) return; // empty over: nothing to say
  const d = overData(balls, over, await teamOf(matchId, innings));
  const { text, source } = await generate(llm, d, timeoutMs, matchId);
  const ins = await pool.query(
    `INSERT INTO over_summaries (match_id, cycle, innings, over, text, source, runs, wickets, score_runs, score_wickets, score_overs)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
    [...key, text, source, d.runs, d.wickets, d.score.runs, d.score.wickets, d.score.overs]);
  if (ins.rowCount) out?.broadcast(matchId, { type: 'over_summary', matchId, cycle, innings, over, text, runs: d.runs, wickets: d.wickets, score: d.score, source });
}

// off the feed path: fire-and-forget after the ball is committed; returns unsubscribe
export function startOverSummaries(llm: LLMProvider, out?: Broadcaster, timeoutMs = 4000): () => void {
  const onBall = (b: Ball) => {
    void (async () => {
      try {
        const overDone = b.legal && b.ballInOver === 6;
        if (!overDone && !b.wicket) return;
        if (!overDone) { // a wicket only closes an over when it is the innings' tenth
          const w = await pool.query('SELECT COUNT(*)::int AS n FROM balls WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND wicket', [b.matchId, b.cycle, b.innings]);
          if (w.rows[0].n < 10) return;
        }
        await summariseOver(llm, out, b.matchId, b.cycle, b.innings, b.over, timeoutMs);
      } catch (e) {
        console.error('over summary failed', e);
      }
    })();
  };
  ballEvents.on('ball', onBall);
  return () => { ballEvents.off('ball', onBall); };
}
