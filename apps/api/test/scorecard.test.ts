import { describe, expect, it } from 'vitest';
import { scorecard } from '../src/matches/scorecard.js';
import type { Ball } from '../src/matches/types.js';

const b = (o: Partial<Ball> = {}): Ball => ({ matchId: 'm', seq: 1, cycle: 0, innings: 1, over: 0, ballInOver: 0, legal: true, runsBat: 0, extras: 0, extraType: null, wicket: false, batter: 'a', nonStriker: 'c', bowler: 'b', commentary: null, ...o });

describe('scorecard', () => {
  it('3 legal + wide + wicket', () => {
    const s = scorecard([b({ runsBat: 1 }), b({ runsBat: 4 }), b({ legal: false, extras: 1, extraType: 'wide' }), b({ wicket: true }), b({})]);
    expect(s).toMatchObject({ runs: 6, wickets: 1, legalBalls: 4, overs: '0.4' });
  });
  it('wide never increments legalBalls', () => {
    expect(scorecard([b({ legal: false, extras: 1, extraType: 'wide' })]).legalBalls).toBe(0);
  });
  it('6 legal = 1.0, rate', () => {
    const s = scorecard(Array.from({ length: 6 }, () => b({ runsBat: 2 })));
    expect(s.overs).toBe('1.0');
    expect(s.runRate).toBe(12);
  });
  it('empty rate 0', () => {
    expect(scorecard([])).toEqual({ runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 });
  });
});
