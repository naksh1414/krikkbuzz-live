import { describe, expect, it } from 'vitest';
import type { Ball } from '@krik/shared';
import { bestBowler, bowlingFigures, currentBowler } from './bowler';

let seq = 0;
const ball = (o: Partial<Ball> = {}): Ball => ({
  matchId: 'm', seq: ++seq, cycle: 1, innings: 1, over: 0, ballInOver: 1, legal: true, runsBat: 0, extras: 0,
  extraType: null, wicket: false, batter: 'A', bowler: 'X', commentary: null, ...o,
});
const over = (n: number, bowler: string, runs = 0) =>
  Array.from({ length: 6 }, (_, i) => ball({ over: n, ballInOver: i + 1, bowler, runsBat: i === 0 ? runs : 0 }));

describe('bowlingFigures', () => {
  it('charges a wide but does not count it as a legal ball', () => {
    const [x] = bowlingFigures([ball({ legal: false, extraType: 'wide', extras: 1 }), ball({ runsBat: 2 })]);
    expect(x).toMatchObject({ runs: 3, balls: 1, overs: '0.1' });
  });
  it('charges no-ball runs off the bat plus the extra', () => {
    expect(bowlingFigures([ball({ legal: false, extraType: 'noball', extras: 1, runsBat: 4 })])[0]!.runs).toBe(5);
  });
  it('does not charge byes or leg byes', () => {
    const [x] = bowlingFigures([ball({ extraType: 'bye', extras: 4 }), ball({ extraType: 'legbye', extras: 1 })]);
    expect(x).toMatchObject({ runs: 0, balls: 2 });
  });
  it('detects maidens only for completed scoreless overs', () => {
    expect(bowlingFigures([...over(0, 'X'), ...over(1, 'X', 1), ...over(2, 'X').slice(0, 3)])[0]).toMatchObject({ maidens: 1, overs: '2.3' });
  });
  it('a wide spoils the maiden', () => {
    const o = over(0, 'X'); o.push(ball({ over: 0, legal: false, extraType: 'wide', extras: 1 }));
    expect(bowlingFigures(o)[0]!.maidens).toBe(0);
  });
  it('counts wickets', () => {
    expect(bowlingFigures([ball({ wicket: true }), ball({ wicket: true })])[0]!.wickets).toBe(2);
  });
  it('economy is 0.00 at zero balls and runs per over otherwise', () => {
    expect(bowlingFigures([ball({ legal: false, extraType: 'wide', extras: 1 })])[0]!.econ).toBe('0.00');
    expect(bowlingFigures([ball({ runsBat: 4 }), ball(), ball()])[0]!.econ).toBe('8.00');
  });
});

describe('currentBowler', () => {
  it('is null for an empty innings', () => expect(currentBowler([])).toBeNull());
  it('changes at the over end and lists this over', () => {
    const inn = [...over(0, 'X', 1), ball({ over: 1, ballInOver: 1, bowler: 'Y', runsBat: 4 })];
    const c = currentBowler(inn)!;
    expect(c.line.name).toBe('Y');
    expect(c.thisOver.map((b) => b.runsBat)).toEqual([4]);
  });
});

describe('bestBowler', () => {
  it('most wickets then fewest runs', () => {
    const inn = [ball({ bowler: 'P', wicket: true, runsBat: 3 }), ball({ bowler: 'Q', wicket: true, runsBat: 1 }), ball({ bowler: 'R' })];
    expect(bestBowler(inn)!.name).toBe('Q');
  });
});
