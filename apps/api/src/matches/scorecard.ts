import type { Ball } from './types.js';

export function scorecard(balls: Ball[]) {
  const runs = balls.reduce((s, b) => s + b.runsBat + b.extras, 0);
  const legalBalls = balls.filter((b) => b.legal).length;
  return {
    runs,
    wickets: balls.filter((b) => b.wicket).length,
    legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    runRate: legalBalls ? Math.round((runs / (legalBalls / 6)) * 100) / 100 : 0,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const oversOf = (legal: number) => `${Math.floor(legal / 6)}.${legal % 6}`;

// full card for one innings. `lineup` = batting order; if the balls name anyone outside it (balls stored before squads), batters come from the balls.
export function inningsCard(balls: Ball[], lineup: string[]) {
  const seen = [...new Set(balls.flatMap((b) => [b.batter, ...(b.nonStriker ? [b.nonStriker] : [])]))];
  const names = seen.every((n) => lineup.includes(n)) ? lineup : seen;
  const out = new Map<string, string>();
  const bat = new Map(names.map((n) => [n, { runs: 0, balls: 0, fours: 0, sixes: 0 }]));
  const bowl = new Map<string, { legal: number; runs: number; wickets: number; over: Map<number, { legal: number; runs: number }> }>();
  const x = { wides: 0, noBalls: 0, byes: 0, legByes: 0 };
  const fow: { wicket: number; score: number; batter: string; over: string }[] = [];
  let score = 0, legal = 0;
  for (const b of balls) {
    const p = bat.get(b.batter)!;
    p.runs += b.runsBat;
    if (b.extraType !== 'wide') p.balls++;
    if (b.runsBat === 4) p.fours++;
    if (b.runsBat === 6) p.sixes++;
    if (b.extraType === 'wide') x.wides += b.extras;
    else if (b.extraType === 'noball') x.noBalls += b.extras;
    else if (b.extraType === 'bye') x.byes += b.extras;
    else if (b.extraType === 'legbye') x.legByes += b.extras;
    const w = bowl.get(b.bowler) ?? { legal: 0, runs: 0, wickets: 0, over: new Map() };
    const conceded = b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extras : 0);
    const o = w.over.get(b.over) ?? { legal: 0, runs: 0 };
    o.runs += conceded; if (b.legal) o.legal++;
    w.over.set(b.over, o);
    w.runs += conceded; if (b.legal) w.legal++;
    bowl.set(b.bowler, w);
    score += b.runsBat + b.extras;
    if (b.legal) legal++;
    if (b.wicket) {
      out.set(b.batter, `b ${b.bowler}`); w.wickets++;
      fow.push({ wicket: fow.length + 1, score, batter: b.batter, over: oversOf(legal) });
    }
  }
  const batting = names.map((name, i) => {
    const p = bat.get(name)!;
    const status = out.has(name) ? 'out' as const : seen.includes(name) ? 'not out' as const : 'did not bat' as const;
    return { name, order: i + 1, status, ...p, sr: p.balls ? r2((p.runs / p.balls) * 100) : 0, ...(out.has(name) && { dismissal: out.get(name)! }) };
  });
  const s = scorecard(balls);
  return {
    batting,
    extras: { ...x, total: x.wides + x.noBalls + x.byes + x.legByes },
    total: { runs: s.runs, wickets: s.wickets, overs: s.overs, runRate: s.runRate },
    bowling: [...bowl].map(([name, w]) => ({
      name, overs: oversOf(w.legal), maidens: [...w.over.values()].filter((o) => o.legal === 6 && o.runs === 0).length,
      runs: w.runs, wickets: w.wickets, econ: w.legal ? r2(w.runs / (w.legal / 6)) : 0,
    })),
    fallOfWickets: fow,
    didNotBat: batting.filter((p) => p.status === 'did not bat').map((p) => p.name),
  };
}
