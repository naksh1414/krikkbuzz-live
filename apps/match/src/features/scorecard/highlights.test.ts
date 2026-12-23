import { describe, expect, it } from 'vitest';
import type { BatLine, FullScorecard } from '@krik/shared';
import { highlights } from './highlights';

const bat = (name: string, runs: number, balls: number, o: Partial<BatLine> = {}): BatLine =>
  ({ name, order: 1, status: 'out', runs, balls, fours: 0, sixes: 0, sr: 100, ...o });
const inn = (battingTeam: 'a' | 'b', batting: BatLine[], bowling: FullScorecard['innings'][0]['bowling']): FullScorecard['innings'][0] => ({
  innings: battingTeam === 'a' ? 1 : 2, battingTeam, batting, bowling, fallOfWickets: [], didNotBat: [],
  extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 }, total: { runs: 0, wickets: 0, overs: '0.0', runRate: 0 },
});

describe('highlights', () => {
  const sc: FullScorecard = { innings: [
    inn('a', [bat('A1', 40, 30, { sixes: 3 }), bat('A2', 40, 25, { fours: 5 }), bat('A3', 0, 0, { status: 'did not bat' })], [{ name: 'B1', overs: '4.0', maidens: 0, runs: 30, wickets: 2, econ: 7.5 }]),
    inn('b', [bat('B1', 10, 8)], [{ name: 'A9', overs: '4.0', maidens: 0, runs: 20, wickets: 2, econ: 5 }, { name: 'A8', overs: '4.0', maidens: 0, runs: 10, wickets: 0, econ: 2.5 }]),
  ] };
  it('picks top scorer by runs then fewer balls', () => {
    expect(highlights(sc).scorer).toMatchObject({ name: 'A2', side: 'a' });
  });
  it('picks best bowler by wickets then fewer runs, on the fielding side', () => {
    expect(highlights(sc).bowler).toMatchObject({ name: 'A9', side: 'a' });
    expect(highlights(sc).bowler?.wickets).toBe(2);
  });
  it('omits boundaries nobody hit', () => {
    expect(highlights(sc).sixes).toMatchObject({ name: 'A1', n: 3 });
    expect(highlights({ innings: [] })).toEqual({ scorer: undefined, bowler: undefined, sixes: undefined, fours: undefined });
  });
});
