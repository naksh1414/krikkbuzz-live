import { ballsSince } from './ballStore.js';
import { getMatch, getSquads } from './repository.js';
import { inningsCard, scorecard } from './scorecard.js';
import { notFound } from '../errors.js';
import type { Ball } from './types.js';

// squads are fixed per match, so every cycle of the demo shows the same two squads;
// balls stored before squads existed keep their old names, which the card reads from the balls
async function load(id: string) {
  const m = await getMatch(id);
  if (!m) throw notFound();
  const all = await ballsSince(id, 0);
  const cycle = all.length ? all[all.length - 1]!.cycle : 0;
  const played = ([1, 2] as const)
    .map((n) => ({ n, balls: all.filter((b: Ball) => b.cycle === cycle && b.innings === n) }))
    .filter((i) => i.balls.length);
  const players = await getSquads(id);
  const side = (t: 'a' | 'b') => players.filter((p) => p.team === t);
  return { m, played, side };
}

const battingTeam = (n: 1 | 2): 'a' | 'b' => (n === 1 ? 'a' : 'b'); // team a bats first

export async function matchDetail(id: string) {
  const { m, played, side } = await load(id);
  const team = (t: 'a' | 'b') => ({
    name: (t === 'a' ? m.teamA : m.teamB) ?? t.toUpperCase(),
    code: (t === 'a' ? m.teamACode : m.teamBCode) ?? '',
    players: side(t).map(({ order, name, role, captain }) => ({ order, name, role, captain })),
  });
  return {
    id: m.id, title: m.title, status: m.status, result: m.result, startedAt: m.startedAt,
    teams: { a: team('a'), b: team('b') }, battingFirst: 'a' as const,
    innings: played.map((i) => {
      const s = scorecard(i.balls);
      return { innings: i.n, battingTeam: battingTeam(i.n), runs: s.runs, wickets: s.wickets, overs: s.overs };
    }),
  };
}

export async function matchScorecard(id: string) {
  const { played, side } = await load(id);
  return { innings: played.map((i) => ({ innings: i.n, battingTeam: battingTeam(i.n), ...inningsCard(i.balls, side(battingTeam(i.n)).map((p) => p.name)) })) };
}
