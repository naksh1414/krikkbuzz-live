import { createSeededRng } from './rng.js';
import { teamsOf } from './squads.js';
import { advance, initialState, matchResult, nextDelivery, type BallDraft } from './outcomes.js';

// full two-innings T20 from a seed; same seed, same match
export function playMatch(seed: number, team1: string, team2: string): { balls: BallDraft[]; result: string } {
  const rng = createSeededRng(seed);
  const balls: BallDraft[] = [];
  const teams = teamsOf(team1, team2);
  let s = initialState(0, 1, () => teams);
  for (;;) {
    const d = nextDelivery(s, rng);
    balls.push(d);
    s = advance(s, d);
    const r = matchResult(balls, team1, team2);
    if (r) return { balls, result: r.result };
  }
}
