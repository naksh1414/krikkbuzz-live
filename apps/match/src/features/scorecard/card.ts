import type { FallOfWicket, MatchDetail, Player, PlayerRole, Side, Team } from '@krik/shared';

/** '1-23 (Arjun Verma, 3.2 ov)' */
export const fowText = (f: FallOfWicket) => `${f.wicket}-${f.score} (${f.batter}, ${f.over} ov)`;

/** Captain / keeper flags from the squad; both false when the name is not in it (legacy names, no squad). */
export function marksFor(team: Team | undefined, name: string): { c: boolean; wk: boolean } {
  const p = team?.players.find((x) => x.name === name);
  return { c: !!p?.captain, wk: p?.role === 'wicketkeeper' };
}

/** Who bats in innings n: from the match record, else batting-first side for innings 1 and the other for innings 2. */
export function battingSide(d: MatchDetail | null | undefined, n: number): Side {
  const known = d?.innings.find((i) => i.innings === n)?.battingTeam;
  const first = d?.battingFirst ?? 'a';
  return known ?? (n === 1 ? first : first === 'a' ? 'b' : 'a');
}

export const ROLE: Record<PlayerRole, { short: string; long: string }> = {
  batter: { short: 'BAT', long: 'Batter' },
  bowler: { short: 'BOWL', long: 'Bowler' },
  'all-rounder': { short: 'AR', long: 'All-rounder' },
  wicketkeeper: { short: 'WK', long: 'Wicketkeeper' },
};

export const inOrder = (ps: Player[]) => [...ps].sort((a, b) => a.order - b.order);
