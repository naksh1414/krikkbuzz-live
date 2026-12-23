import { ballEvents } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';
import { HttpError } from '../errors.js';
import { bucketOf, points, type Bucket } from './scoring.js';
import { matchEnded } from '../matches/repository.js';
import * as repo from './repository.js';

export async function predict(userId: number, matchId: string, innings: number, over: number, bucket: Bucket) {
  if (await matchEnded(matchId)) throw new HttpError(423, { error: 'match has ended' });
  const { result, prediction } = await repo.insertPrediction(userId, matchId, innings, over, bucket);
  if (result === 'no_match') throw new HttpError(404, { error: 'not found' });
  if (result === 'duplicate') throw new HttpError(409, { error: 'already predicted' });
  if (result === 'locked') throw new HttpError(423, { error: 'over already started' });
  return prediction!;
}

export const getLeaderboard = repo.leaderboard;

export async function settleOver(matchId: string, cycle: number, innings: number, over: number, out?: Broadcaster): Promise<void> {
  const actual = bucketOf(await repo.overRuns(matchId, cycle, innings, over));
  const rows = (await repo.unsettled(matchId, cycle, innings, over)).map((p) => ({ userId: p.userId, points: points(p.bucket, actual) }));
  if (rows.length) await repo.writePoints(matchId, cycle, innings, over, rows);
  out?.broadcast(matchId, { type: 'leaderboard', rows: await repo.leaderboard(matchId) });
}

// settle when the 6th legal ball lands; returns unsubscribe
export function startPredictions(out: Broadcaster): () => void {
  const onBall = (b: Ball) => {
    if (!(b.legal && b.ballInOver === 6)) return;
    settleOver(b.matchId, b.cycle, b.innings, b.over, out).catch((e) => console.error('settle failed', e));
  };
  ballEvents.on('ball', onBall);
  return () => { ballEvents.off('ball', onBall); };
}
