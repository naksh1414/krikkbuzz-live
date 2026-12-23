import { describe, expect, it } from 'vitest';
import type { Ball } from '@krik/shared';
import { fxFor } from './fx';

const ball = (seq: number, o: Partial<Ball> = {}): Ball => ({
  matchId: 'm', seq, cycle: 1, innings: 1, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0,
  extraType: null, wicket: false, batter: 'A', bowler: 'B', commentary: null, ...o,
});

describe('fxFor', () => {
  it('never triggers on the first load', () => {
    expect(fxFor(null, [ball(1, { runsBat: 6 }), ball(2, { wicket: true })])).toBeNull();
  });
  it('never triggers for a replayed batch', () => {
    const replay = [1, 2, 3, 4].map((s) => ball(s, { runsBat: 6 }));
    expect(fxFor(0, replay)).toBeNull();
  });
  it('ignores balls already seen', () => {
    expect(fxFor(2, [ball(1, { runsBat: 6 }), ball(2, { runsBat: 6 })])).toBeNull();
  });
  it('triggers six and four for a live ball', () => {
    expect(fxFor(1, [ball(1), ball(2, { runsBat: 6 })])?.fx).toBe('fx-six');
    expect(fxFor(1, [ball(1), ball(2, { runsBat: 4 })])?.fx).toBe('fx-four');
    expect(fxFor(1, [ball(1), ball(2, { runsBat: 1 })])).toBeNull();
  });
  it('wicket beats four and six', () => {
    expect(fxFor(1, [ball(1), ball(2, { runsBat: 4 }), ball(3, { wicket: true })])?.fx).toBe('fx-wicket');
    expect(fxFor(1, [ball(1), ball(2, { runsBat: 6 }), ball(3, { wicket: true })])?.fx).toBe('fx-wicket');
  });
});
