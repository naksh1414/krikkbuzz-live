import type { Ball } from '@krik/shared';

export type Target = { innings: 1 | 2; over: number } | null;

/** The over after the one in progress, which has no balls yet. Over 0 when nothing has been bowled. */
export function nextOver(balls: Ball[]): Target {
  const last = balls.at(-1);
  return last ? { innings: last.innings, over: last.over + 1 } : null;
}
