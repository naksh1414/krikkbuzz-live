import type { Ball } from './types.js';

export function scorecard(balls: Ball[]) {
  const runs = balls.reduce((s, b) => s + b.runsBat + b.extras, 0);
  const legalBalls = balls.filter((b) => b.legal).length;
  return {
    runs,
    wickets: balls.filter((b) => b.wicket).length,
    legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0,
  };
}
