import { describe, expect, it } from 'vitest';
import type { MatchSummary } from '@krik/shared';
import { filterMatches, teamCodes } from './filter';

const m = (id: string, title: string, status: string, result: string | null = null): MatchSummary =>
  ({ id, title, status, result, score: null });
const list = [m('1', 'India vs Australia', 'live'), m('2', 'England vs Pakistan', 'completed', 'England won by 5 runs')];

describe('filterMatches', () => {
  it('matches title, result and status case-insensitively', () => {
    expect(filterMatches(list, 'INDIA', 'all').map((x) => x.id)).toEqual(['1']);
    expect(filterMatches(list, 'won by', 'all').map((x) => x.id)).toEqual(['2']);
    expect(filterMatches(list, 'complet', 'all').map((x) => x.id)).toEqual(['2']);
  });
  it('combines chip and query', () => {
    expect(filterMatches(list, '', 'live').map((x) => x.id)).toEqual(['1']);
    expect(filterMatches(list, 'england', 'live')).toEqual([]);
  });
  it('derives team codes', () => {
    expect(teamCodes('India vs Australia')).toEqual(['IND', 'AUS']);
    expect(teamCodes('South Africa vs New Zealand, 1st T20I')).toEqual(['SA', 'NZ']);
    expect(teamCodes('Final')).toEqual([]);
  });
});
