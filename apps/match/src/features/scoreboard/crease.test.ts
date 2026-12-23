import { describe, expect, it } from 'vitest';
import type { Ball } from '@krik/shared';
import { atCrease } from './crease';

let seq = 0;
const ball = (o: Partial<Ball> = {}): Ball => ({
  matchId: 'm', seq: ++seq, cycle: 1, innings: 1, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0,
  extraType: null, wicket: false, batter: 'A', nonStriker: 'B', bowler: 'X', commentary: null, ...o,
});
const names = (inn: Ball[]) => atCrease(inn).map((r) => `${r.name}${r.onStrike ? '*' : ''}`);

describe('atCrease', () => {
  it('is empty for an empty innings', () => expect(atCrease([])).toEqual([]));
  it('keeps the strike on even runs', () => expect(names([ball({ runsBat: 2 })])).toEqual(['A*', 'B']));
  it('swaps the strike on odd runs', () => expect(names([ball({ runsBat: 1 })])).toEqual(['A', 'B*']));
  it('swaps on odd byes but not on a wide', () => {
    expect(names([ball({ extraType: 'legbye', extras: 1 })])).toEqual(['A', 'B*']);
    expect(names([ball({ legal: false, extraType: 'wide', extras: 1 })])).toEqual(['A*', 'B']);
  });
  it('swaps at the end of an over', () => {
    const o = Array.from({ length: 6 }, (_, i) => ball({ ballInOver: i + 1 }));
    expect(names(o)).toEqual(['A', 'B*']);
  });
  it('odd runs on the last ball cancel the over swap', () => {
    const o = Array.from({ length: 6 }, (_, i) => ball({ ballInOver: i + 1, runsBat: i === 5 ? 1 : 0 }));
    expect(names(o)).toEqual(['A*', 'B']);
  });
  it('shows a new batter after a wicket', () => {
    const r = atCrease([ball({ wicket: true })]);
    expect(r.map((x) => [x.name, x.onStrike])).toEqual([[null, true], ['B', false]]);
  });
  it('shows only the striker when nonStriker is null or missing', () => {
    expect(names([ball({ nonStriker: null })])).toEqual(['A*']);
    expect(names([ball({ nonStriker: undefined, runsBat: 1 })])).toEqual(['A*']);
  });
  it('totals runs, legal balls faced, boundaries and strike rate per batter', () => {
    const inn = [
      ball({ runsBat: 4 }), ball({ runsBat: 6 }), ball({ legal: false, extraType: 'wide', extras: 1 }),
      ball({ legal: false, extraType: 'noball', extras: 1, runsBat: 0 }), ball({ runsBat: 0 }),
    ];
    expect(atCrease(inn)[0]).toMatchObject({ name: 'A', runs: 10, balls: 4, fours: 1, sixes: 1, sr: '250.0' });
  });
  it('strike rate is 0.0 before a ball is faced', () => {
    expect(atCrease([ball({ batter: 'C', nonStriker: 'A', legal: false, extraType: 'wide', extras: 1 })])[1]).toMatchObject({ balls: 0, sr: '0.0' });
  });
});
