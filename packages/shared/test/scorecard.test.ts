import { expect, it } from 'vitest';
import { currentScorecard, inningsTally, matchOver, mergeBalls, nextTarget } from '../src/scorecard';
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
it('matchOver: target passed mid-innings, both innings done, ignores older cycles', () => {
  const inn = (i: 1 | 2, n: number, from: number, o: Partial<Ball> = {}) => Array.from({ length: n }, (_, k) => b(from + k, { innings: i, ...o }));
  const one = inn(1, 120, 1); // 120 all legal
  expect(inningsTally(one, 1)).toEqual({ runs: 120, done: true });
  expect(matchOver(one)).toBe(false);
  expect(matchOver([...one, ...inn(2, 120, 121)])).toBe(true); // tie after 20 overs
  expect(matchOver([...one, ...inn(2, 121, 121, { legal: false })])).toBe(true); // 121 off wides
  expect(matchOver([...one, ...inn(2, 30, 121)])).toBe(false);
  expect(matchOver([...one, ...inn(2, 121, 121, { legal: false }), b(400, { cycle: 1 })])).toBe(false);
  expect(matchOver([])).toBe(false);
});
it('nextTarget: next over, then innings 2 over 1, then the next match over 1; never over 21', () => {
  const over = (i: 1 | 2, o: number, from: number) => Array.from({ length: 6 }, (_, k) => b(from + k, { innings: i, over: o }));
  const inn1 = Array.from({ length: 20 }, (_, o) => over(1, o, o * 6 + 1)).flat();
  expect(nextTarget([])).toBeNull();
  expect(nextTarget(inn1.slice(0, 7))).toMatchObject({ cycle: 0, innings: 1, over: 2, note: null });
  expect(nextTarget(inn1.slice(0, 115))).toMatchObject({ cycle: 0, innings: 2, over: 0 }); // during over 20
  expect(nextTarget(inn1)).toMatchObject({ cycle: 0, innings: 2, over: 0, note: expect.stringContaining('2nd innings') });
  const out = Array.from({ length: 10 }, (_, k) => b(k + 1, { wicket: true, runsBat: 0 }));
  expect(nextTarget(out)).toMatchObject({ innings: 2, over: 0 }); // all out
  const chase = [...inn1, ...over(2, 0, 121)];
  expect(nextTarget(chase)).toMatchObject({ cycle: 0, innings: 2, over: 1 });
  const won = [...chase, b(200, { innings: 2, over: 1, runsBat: 120 })];
  expect(nextTarget(won)).toMatchObject({ cycle: 1, innings: 1, over: 0 });
  const last = [...inn1, ...Array.from({ length: 20 }, (_, o) => over(2, o, 121 + o * 6).map((x) => ({ ...x, runsBat: 0 }))).flat()];
  expect(nextTarget(last.slice(0, -3))).toMatchObject({ cycle: 1, innings: 1, over: 0 }); // during the last over
  expect(nextTarget(last)).toMatchObject({ cycle: 1, innings: 1, over: 0 });
  expect(nextTarget([...won, b(300, { cycle: 1 })])).toMatchObject({ cycle: 1, innings: 1, over: 1 });
});
