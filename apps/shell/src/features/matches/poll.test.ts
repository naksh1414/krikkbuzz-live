import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@krik/shared';
import { changedScores, nextDelay } from './poll';

const m = (id: string, status: string, runs = 0, overs = '0.0'): MatchSummary => ({
  id, title: 'A vs B', status,
  score: { runs, wickets: 0, legalBalls: 0, overs, runRate: 0 },
});

describe('nextDelay', () => {
  it('5 s with a live match, 30 s without', () => {
    expect(nextDelay([m('1', 'live')], 0)).toBe(5000);
    expect(nextDelay([m('1', 'completed')], 0)).toBe(30000);
    expect(nextDelay(null, 0)).toBe(30000);
  });
  it('backs off 5,10,20,40,60 and caps', () => {
    expect([1, 2, 3, 4, 5, 9].map((f) => nextDelay([m('1', 'live')], f))).toEqual([5000, 10000, 20000, 40000, 60000, 60000]);
  });
});

describe('changedScores', () => {
  it('flags only matches whose score moved', () => {
    const a = [m('1', 'live', 10, '1.0'), m('2', 'live', 5, '0.3')];
    const b = [m('1', 'live', 14, '1.1'), m('2', 'live', 5, '0.3'), m('3', 'live', 1)];
    expect(changedScores(a, b)).toEqual(['1']);
  });
  it('nothing on first load', () => expect(changedScores(null, [m('1', 'live')])).toEqual([]));
});
