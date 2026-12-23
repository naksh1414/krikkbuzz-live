import { createSeededRng } from './rng.js';
import { teamsOf } from './squads.js';
import { advance, initialState, nextDelivery, type BallDraft } from './outcomes.js';
import { scorecard } from '../matches/scorecard.js';
import type { Ball } from '../matches/types.js';

// full two-innings T20 from a seed; same seed, same match
export function playMatch(seed: number, team1: string, team2: string): { balls: BallDraft[]; result: string } {
  const rng = createSeededRng(seed);
  const balls: BallDraft[] = [];
  const teams = teamsOf(team1, team2);
  let target = Infinity;
  let runs = 0;
  for (const innings of [1, 2] as const) {
    let s = initialState(0, innings, () => teams);
    runs = 0;
    while (s.innings === innings && s.cycle === 0) {
      const d = nextDelivery(s, rng);
      balls.push(d);
      runs += d.runsBat + d.extras;
      s = advance(s, d);
      if (runs >= target) break; // chase done
    }
    if (innings === 1) target = runs + 1;
  }
  const sc = (n: number) => scorecard(balls.filter((b) => b.innings === n) as Ball[]);
  const [a, b] = [sc(1), sc(2)];
  const result = b.runs >= target ? `${team2} won by ${10 - b.wickets} wickets (${120 - b.legalBalls} balls left)`
    : b.runs === a.runs ? 'Match tied' : `${team1} won by ${a.runs - b.runs} runs`;
  return { balls, result };
}
