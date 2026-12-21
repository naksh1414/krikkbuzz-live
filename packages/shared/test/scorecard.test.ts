import { expect, it } from 'vitest';
import { currentScorecard, mergeBalls } from '../src/scorecard';
import type { Ball } from '../src/types';

const b = (seq: number, o: Partial<Ball> = {}): Ball => ({
  matchId: 'demo', seq, cycle: 0, innings: 1, over: 0, ballInOver: 0, legal: true, runsBat: 1,
  extras: 0, extraType: null, wicket: false, batter: 'a', bowler: 'b', commentary: null, ...o,
});

it('wide adds runs but not legal balls; overs format', () => {
  const c = currentScorecard([b(1), b(2), b(3), b(4, { legal: false, runsBat: 0, extras: 1, extraType: 'wide' }), b(5, { wicket: true, runsBat: 0 })])!;
  expect([c.runs, c.wickets, c.overs, c.legalBalls]).toEqual([4, 1, '0.4', 4]);
});
it('empty is null; only latest innings counts; merge dedupes', () => {
  expect(currentScorecard([])).toBeNull();
  expect(currentScorecard([b(1), b(2, { innings: 2 })])!.runs).toBe(1);
  expect(mergeBalls([b(2), b(1)], [b(2)]).map((x) => x.seq)).toEqual([1, 2]);
});
