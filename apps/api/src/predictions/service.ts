import { ballEvents } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
import { HttpError } from '../errors.js';
import { bucketOf, points, type Bucket } from './scoring.js';
import { matchEnded } from '../matches/repository.js';
import * as repo from './repository.js';

export async function predict(userId: number, matchId: string, innings: 1 | 2, over: number, bucket: Bucket) {
  if (await matchEnded(matchId)) throw new HttpError(423, { error: 'match has ended' });
  const { result, prediction } = await repo.insertPrediction(userId, matchId, innings, over, bucket);
  if (result === 'no_match') throw new HttpError(404, { error: 'not found' });
  if (result === 'duplicate') throw new HttpError(409, { error: 'already predicted' });
  if (result === 'locked') throw new HttpError(423, { error: 'over already started' });
  return prediction!;
}

export const getLeaderboard = repo.leaderboard;

// bowled=false: the match ended before this over, so it scores 0
export async function settleOver(matchId: string, cycle: number, innings: number, over: number, out?: Broadcaster, bowled = true): Promise<void> {
  const actual = bucketOf(await repo.overRuns(matchId, cycle, innings, over));
  const rows = (await repo.unsettled(matchId, cycle, innings, over)).map((p) => ({ userId: p.userId, points: bowled ? points(p.bucket, actual) : 0 }));
  if (rows.length) await repo.writePoints(matchId, cycle, innings, over, rows);
  out?.broadcast(matchId, { type: 'leaderboard', rows: await repo.leaderboard(matchId) });
}

// everything still open in a finished cycle: a part over (chase won, all out) and overs never bowled
export async function settleCycle(matchId: string, cycle: number, out?: Broadcaster): Promise<void> {
  for (const o of await repo.unsettledOvers(matchId, cycle)) await settleOver(matchId, cycle, o.innings, o.over, out, o.bowled);
}

// settle when the 6th legal ball lands, and the rest when the match ends; returns unsubscribe
export function startPredictions(out: Broadcaster): () => void {
  const onBall = (b: Ball) => {
    if (!(b.legal && b.ballInOver === 6)) return;
    settleOver(b.matchId, b.cycle, b.innings, b.over, out).catch((e) => console.error('settle failed', e));
  };
  const onEnd = (e: { matchId: string; cycle: number }) => { settleCycle(e.matchId, e.cycle, out).catch((err) => console.error('settle failed', err)); };
  ballEvents.on('ball', onBall);
  ballEvents.on('match_end', onEnd);
  return () => { ballEvents.off('ball', onBall); ballEvents.off('match_end', onEnd); };
}
