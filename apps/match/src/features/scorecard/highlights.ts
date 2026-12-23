import type { FullScorecard, Side } from '@krik/shared';

type Pick = { name: string; side: Side };
export type Highlights = {
  scorer?: Pick & { runs: number; balls: number; sr: number };
  bowler?: Pick & { wickets: number; runs: number; overs: string; econ: number };
  sixes?: Pick & { n: number };
  fours?: Pick & { n: number };
};

const best = <T>(xs: T[], better: (a: T, b: T) => boolean): T | undefined => xs.reduce<T | undefined>((m, x) => (!m || better(x, m) ? x : m), undefined);

/** Match highlights from the full scorecard. Bowlers belong to the side that did not bat. */
export function highlights(sc: FullScorecard): Highlights {
  const bats = sc.innings.flatMap((c) => c.batting.filter((b) => b.status !== 'did not bat').map((b) => ({ ...b, side: c.battingTeam })));
  const bowls = sc.innings.flatMap((c) => c.bowling.map((b) => ({ ...b, side: (c.battingTeam === 'a' ? 'b' : 'a') as Side })));
  const sc1 = best(bats, (a, b) => a.runs > b.runs || (a.runs === b.runs && a.balls < b.balls));
  const bw = best(bowls, (a, b) => a.wickets > b.wickets || (a.wickets === b.wickets && a.runs < b.runs));
  const s6 = best(bats, (a, b) => a.sixes > b.sixes);
  const s4 = best(bats, (a, b) => a.fours > b.fours);
  return {
    scorer: sc1 && { name: sc1.name, side: sc1.side, runs: sc1.runs, balls: sc1.balls, sr: sc1.sr },
    bowler: bw && { name: bw.name, side: bw.side, wickets: bw.wickets, runs: bw.runs, overs: bw.overs, econ: bw.econ },
    sixes: s6 && s6.sixes > 0 ? { name: s6.name, side: s6.side, n: s6.sixes } : undefined,
    fours: s4 && s4.fours > 0 ? { name: s4.name, side: s4.side, n: s4.fours } : undefined,
  };
}
