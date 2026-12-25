import { ballEvents } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
import { pool } from '../db/pool.js';
import { numbersGrounded } from './grounding.js';
import { bump } from './metrics.js';
import type { LLMProvider } from './provider.js';

const SYSTEM =
  'You are a cricket commentator. Write one short sentence of commentary for the delivery described by the JSON. ' +
  'Use only facts in the JSON; do not mention any number that is not in it. Plain text only, at most 12 words. ' +
  'over and ballInOver are 1-based (over 8 is the eighth over, ballInOver 3 is the third ball).';
const MAX_INFLIGHT = 4; // shortcut: bursts (admin simulate) beyond this use the template; add a real queue if LLM latency matters

export function templateCommentary(b: Ball): string {
  if (b.wicket) return `WICKET! ${b.bowler} removes ${b.batter}.`;
  if (b.extraType === 'wide') return `Wide from ${b.bowler}.`;
  if (b.extraType === 'noball') return `No ball from ${b.bowler}.`;
  if (b.runsBat === 6) return `SIX! ${b.batter} clears the rope off ${b.bowler}.`;
  if (b.runsBat === 4) return `FOUR! ${b.batter} finds the boundary off ${b.bowler}.`;
  if (b.runsBat === 0) return `Dot ball. ${b.batter} defends ${b.bowler}.`;
  return `${b.batter} takes ${b.runsBat} off ${b.bowler}.`;
}

const row = ({ commentary: _c, ...r }: Ball) => ({ ...r, over: r.over + 1 }); // stored over is 0-based

async function generate(llm: LLMProvider, b: Ball, timeoutMs: number): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const text = await Promise.race([
      llm.complete({ system: SYSTEM, user: JSON.stringify(row(b)), timeoutMs, priority: b.matchId === 'demo' ? 'commentary' : 'live' }),
      new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('llm timeout')), timeoutMs); }),
    ]);
    const t = text.trim().replace(/\s+/g, ' ');
    if (t && t.length <= 240 && numbersGrounded(t, row(b))) return t;
    bump('grounding.commentary');
    return templateCommentary(b);
  } catch {
    bump('fallback.commentary');
    return templateCommentary(b);
  } finally {
    clearTimeout(timer);
  }
}

// never awaited by appendBall; returns unsubscribe
export function startCommentary(llm: LLMProvider, out?: Broadcaster, timeoutMs = 3000): () => void {
  let inflight = 0;
  const onBall = (b: Ball) => {
    void (async () => {
      try {
        let text: string;
        // free-tier quota is tiny and shared with Ask: only highlights get the LLM, the rest use the template
        if (inflight >= MAX_INFLIGHT || !(b.wicket || b.runsBat >= 4)) text = templateCommentary(b);
        else { inflight++; try { text = await generate(llm, b, timeoutMs); } finally { inflight--; } }
        await pool.query('UPDATE balls SET commentary=$3 WHERE match_id=$1 AND seq=$2', [b.matchId, b.seq, text]);
        out?.broadcast(b.matchId, { type: 'commentary', seq: b.seq, text });
      } catch (e) {
        console.error('commentary failed', e);
      }
    })();
  };
  ballEvents.on('ball', onBall);
  return () => { ballEvents.off('ball', onBall); };
}
