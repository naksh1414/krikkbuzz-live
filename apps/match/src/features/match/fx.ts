import type { Ball } from '@krik/shared';

export type Fx = 'fx-six' | 'fx-four' | 'fx-wicket';
export type FxEvent = { fx: Fx; ball: Ball };
export const FX: Fx[] = ['fx-six', 'fx-four', 'fx-wicket'];

// A bigger jump than this is a replay or catch-up after a reconnect, not live play.
const MAX_LIVE = 3;

/** The effect for balls newer than prevSeq. null while prevSeq is unknown (first load) or for a replay batch. */
export function fxFor(prevSeq: number | null, balls: Ball[]): FxEvent | null {
  if (prevSeq === null) return null;
  const fresh = balls.filter((b) => b.seq > prevSeq);
  if (fresh.length === 0 || fresh.length > MAX_LIVE) return null;
  const wicket = fresh.find((b) => b.wicket);
  if (wicket) return { fx: 'fx-wicket', ball: wicket };
  const six = fresh.find((b) => b.runsBat === 6);
  if (six) return { fx: 'fx-six', ball: six };
  const four = fresh.find((b) => b.runsBat === 4);
  return four ? { fx: 'fx-four', ball: four } : null;
}
