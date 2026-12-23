import { describe, expect, it } from 'vitest';
import type { Ball } from '@krik/shared';
import { breakEnd, chase, countdown, mergeSummaries, overSlots, partnership, type Summary } from './derive';

const ball = (seq: number, o: Partial<Ball> = {}): Ball => ({
  matchId: 'm', seq, cycle: 1, innings: 1, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0,
  extraType: null, wicket: false, batter: 'A', bowler: 'B', commentary: null, ...o,
});

describe('overSlots', () => {
  it('fills slots and leaves placeholders for the remaining legal balls', () => {
    const s = overSlots([ball(1, { over: 1 }), ball(2, { over: 1 }), ball(3, { over: 1, legal: false, extraType: 'wide', extras: 1 })]);
    expect(s.balls).toHaveLength(3);
    expect(s.empty).toBe(4);
  });
  it('only counts the latest over, and resets on request', () => {
    const inn = [ball(1, { over: 0 }), ball(2, { over: 1 })];
    expect(overSlots(inn).balls).toHaveLength(1);
    expect(overSlots(inn, true)).toEqual({ balls: [], empty: 6 });
  });
});

describe('chase', () => {
  it('needs target minus runs off the balls left', () => {
    const inn = Array.from({ length: 12 }, (_, i) => ball(i, { runsBat: 1 }));
    expect(chase(30, inn)).toMatchObject({ target: 31, need: 19, left: 108 });
  });
  it('has no required rate once the target is reached, or when balls are gone', () => {
    expect(chase(0, [ball(1, { runsBat: 4 })])?.rrr).toBe(0);
    expect(chase(10, Array.from({ length: 120 }, (_, i) => ball(i)))).toBeNull();
  });
});

describe('partnership', () => {
  it('counts from the last wicket', () => {
    const inn = [ball(1, { runsBat: 4 }), ball(2, { wicket: true }), ball(3, { runsBat: 1 }), ball(4, { extras: 1, legal: false, extraType: 'wide' })];
    expect(partnership(inn)).toEqual({ runs: 2, balls: 1 });
  });
  it('is the whole innings with no wicket and empty right after one', () => {
    expect(partnership([ball(1, { runsBat: 2 })])).toEqual({ runs: 2, balls: 1 });
    expect(partnership([ball(1, { wicket: true })])).toEqual({ runs: 0, balls: 0 });
  });
});

describe('countdown', () => {
  it('formats m:ss and never goes negative', () => {
    expect(countdown(24_000, 0)).toEqual({ secs: 24, label: '0:24' });
    expect(countdown(65_000, 0).label).toBe('1:05');
    expect(countdown(0, 5000)).toEqual({ secs: 0, label: '0:00' });
  });
  it('caps a break end that would outlast the break (clock skew)', () => {
    expect(breakEnd(new Date(100_000).toISOString(), 30_000, 0)).toBe(30_000);
    expect(breakEnd(new Date(10_000).toISOString(), 30_000, 0)).toBe(10_000);
  });
});

describe('mergeSummaries', () => {
  const s = (over: number, text: string, innings = 1): Summary => ({ cycle: 1, innings, over, text, runs: 0, wickets: 0, score: { runs: 0, wickets: 0, overs: '0.0' }, source: 'ai' });
  it('dedupes by cycle, innings and over; the newer copy wins', () => {
    const m = mergeSummaries([s(0, 'a'), s(1, 'b')], [s(1, 'c'), s(0, 'x', 2)]);
    expect(m).toHaveLength(3);
    expect(m.find((x) => x.over === 1)?.text).toBe('c');
  });
});
