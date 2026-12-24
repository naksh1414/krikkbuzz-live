import type { MatchSummary } from '@krik/shared';
import { isLive } from './filter';

export const LIVE_MS = 5_000;
export const IDLE_MS = 30_000;
export const MAX_BACKOFF_MS = 60_000;

/** Delay before the next fetch: 5 s while a match is live, 30 s otherwise; doubles per consecutive failure up to 60 s. */
export function nextDelay(matches: MatchSummary[] | null, failures: number): number {
  if (failures > 0) return Math.min(LIVE_MS * 2 ** (failures - 1), MAX_BACKOFF_MS);
  return matches?.some(isLive) ? LIVE_MS : IDLE_MS;
}

const scoreKey = (m: MatchSummary) =>
  `${m.score ? `${m.score.runs}/${m.score.wickets}@${m.score.overs}` : ''}|${(m.innings ?? []).map((i) => `${i.runs}/${i.wickets}@${i.overs}`).join(',')}`;

/** Ids of matches present in both lists whose score changed. */
export function changedScores(prev: MatchSummary[] | null, next: MatchSummary[]): string[] {
  if (!prev) return [];
  const old = new Map(prev.map((m) => [m.id, scoreKey(m)]));
  return next.filter((m) => old.has(m.id) && old.get(m.id) !== scoreKey(m)).map((m) => m.id);
}
