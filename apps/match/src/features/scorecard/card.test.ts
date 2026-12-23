import { describe, expect, it } from 'vitest';
import type { MatchDetail, Team } from '@krik/shared';
import { battingSide, fowText, inOrder, marksFor } from './card';

const team: Team = { name: 'India', code: 'IND', players: [
  { order: 2, name: 'Kabir', role: 'wicketkeeper', captain: false },
  { order: 1, name: 'Arjun', role: 'batter', captain: true },
] };
const detail = (battingFirst: 'a' | 'b', innings: MatchDetail['innings'] = []) =>
  ({ battingFirst, innings, teams: { a: team, b: team } }) as unknown as MatchDetail;

describe('card helpers', () => {
  it('formats a fall of wickets entry', () => {
    expect(fowText({ wicket: 1, score: 23, batter: 'Arjun Verma', over: '3.2' })).toBe('1-23 (Arjun Verma, 3.2 ov)');
  });
  it('flags captain and keeper, none for unknown names', () => {
    expect(marksFor(team, 'Arjun')).toEqual({ c: true, wk: false });
    expect(marksFor(team, 'Kabir')).toEqual({ c: false, wk: true });
    expect(marksFor(team, 'Rohit')).toEqual({ c: false, wk: false });
    expect(marksFor(undefined, 'Arjun')).toEqual({ c: false, wk: false });
  });
  it('finds the batting side', () => {
    expect(battingSide(detail('b'), 1)).toBe('b');
    expect(battingSide(detail('b'), 2)).toBe('a');
    expect(battingSide(detail('a', [{ innings: 2, battingTeam: 'b', runs: 0, wickets: 0, overs: '0.0' }]), 2)).toBe('b');
    expect(battingSide(null, 2)).toBe('b');
  });
  it('sorts the XI by batting order', () => {
    expect(inOrder(team.players).map((p) => p.name)).toEqual(['Arjun', 'Kabir']);
  });
});
