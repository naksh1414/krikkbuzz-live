import { expect, it } from 'vitest';
import { historyLabel, outcome, outcomeText, overLabel, overNo, statusSentence, trackerDots, type StatusIn } from '../src/predict';
import type { Ball } from '../src/types';

const b = (seq: number, o: Partial<Ball> = {}): Ball => ({
  matchId: 'demo', seq, cycle: 0, innings: 1, over: 0, ballInOver: 0, legal: true, runsBat: 1,
  extras: 0, extraType: null, wicket: false, batter: 'a', bowler: 'b', commentary: null, ...o,
});
const over = (n: number, runs: number, o: Partial<Ball> = {}) => Array.from({ length: 6 }, (_, i) => b(n * 6 + i, { over: n, runsBat: i === 0 ? runs : 0, ...o }));

it('over labels are 1-based and clamped', () => {
  expect([overNo(0), overNo(6), overNo(19), overNo(25), overNo(-3)]).toEqual([1, 7, 20, 20, 1]);
  expect(overLabel(6)).toBe('Over 7');
  expect(historyLabel({ innings: 1, over: 6 })).toBe('Inn 1 · Over 7');
});
it('outcome: exact, one away, missed, unsettled', () => {
  const balls = over(6, 9);
  const p = (bucket: '0-5' | '6-10' | '11+') => ({ innings: 1 as const, over: 6, bucket });
  expect(outcome(p('6-10'), balls)).toEqual({ actual: 9, points: 10, status: 'won' });
  expect(outcome(p('11+'), balls)?.status).toBe('close');
  expect(outcome(p('0-5'), over(6, 12))?.status).toBe('missed');
  expect(outcome(p('6-10'), over(6, 9).slice(0, 4))).toBeNull();
  expect(outcomeText(p('6-10'), outcome(p('6-10'), balls)!)).toBe('Over 7: you said 6–10, actual 9 runs · +10 points');
});
it('tracker: done, current, target, future', () => {
  const balls = [...over(0, 1), ...over(1, 1).slice(0, 4)]; // over 2 in progress
  const d = trackerDots({ cycle: 0, innings: 1, over: 2, note: null }, balls);
  expect(d.slice(0, 4)).toEqual(['done', 'current', 'target', 'future']);
  expect(d).toHaveLength(20);
  // next innings: all future but the first over
  const n = trackerDots({ cycle: 0, innings: 2, over: 0, note: 'x' }, balls);
  expect(n[0]).toBe('target'); expect(n.filter((x) => x === 'target')).toHaveLength(1); expect(n.includes('done')).toBe(false);
});
it('status sentences', () => {
  const base: StatusIn = { target: { cycle: 0, innings: 1, over: 6, note: null }, ended: false, locked: false, saved: false, liveOver: 5, bowled: 4, breakSecs: 0 };
  expect(statusSentence(base)).toBe('Over 6 is being bowled, 4 of 6 balls. Predictions for over 7 are open until it starts.');
  expect(statusSentence({ ...base, locked: true })).toBe('Over 7 has started, predictions closed. Pick over 8.');
  expect(statusSentence({ ...base, breakSecs: 75, target: { cycle: 0, innings: 2, over: 0, note: 'n' } })).toContain('Innings break. 2nd innings starts in 1:15');
  expect(statusSentence({ ...base, breakSecs: 9, target: { cycle: 1, innings: 1, over: 0, note: 'n' } })).toContain('Next match starts in 0:09');
  expect(statusSentence({ ...base, ended: true })).toContain('Match complete');
  expect(statusSentence({ ...base, saved: true })).toContain('locked in');
});
