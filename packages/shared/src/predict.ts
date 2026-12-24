import type { Ball, Bucket, Prediction } from './types';
import type { Target } from './scorecard';

export const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];
export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
export const bucketLabel = (b: Bucket): string => (b === '11+' ? '11+ runs' : `${b.replace('-', '–')} runs`);

/** 1-based over number, clamped to 1..20 (the API is 0-based). */
export const overNo = (over: number): number => Math.min(20, Math.max(1, Math.floor(over) + 1));
export const overLabel = (over: number): string => `Over ${overNo(over)}`;
export const ordinal = (n: 1 | 2): string => (n === 1 ? '1st' : '2nd');
export const historyLabel = (p: { innings: 1 | 2; over: number }): string => `Inn ${p.innings} · Over ${overNo(p.over)}`;

export type Outcome = { actual: number; points: 0 | 3 | 10; status: 'won' | 'close' | 'missed' };

/** Settled result of a prediction (the over has 6 legal balls), else null. Mirrors the server scoring. */
export function outcome(p: Prediction, balls: Ball[]): Outcome | null {
  const last = balls.at(-1);
  if (!last) return null;
  const o = balls.filter((b) => b.cycle === (p.cycle ?? last.cycle) && b.innings === p.innings && b.over === p.over);
  if (o.filter((b) => b.legal).length < 6) return null;
  const actual = o.reduce((n, b) => n + b.runsBat + b.extras, 0);
  const d = Math.abs(BUCKETS.indexOf(p.bucket) - BUCKETS.indexOf(bucketOf(actual)));
  return d === 0 ? { actual, points: 10, status: 'won' } : d === 1 ? { actual, points: 3, status: 'close' } : { actual, points: 0, status: 'missed' };
}

export const outcomeText = (p: Prediction, o: Outcome): string =>
  `${overLabel(p.over)}: you said ${bucketLabel(p.bucket).replace(' runs', '')}, actual ${o.actual} runs · ${o.points ? `+${o.points}` : '0'} points`;

export type Dot = 'done' | 'current' | 'target' | 'future';

/** 20 dots for the target's innings: done, the over being bowled, the target, future. */
export function trackerDots(target: Target, balls: Ball[]): Dot[] {
  const last = balls.at(-1);
  const same = !!last && last.cycle === target.cycle && last.innings === target.innings;
  const bowling = same && balls.filter((b) => b.cycle === last.cycle && b.innings === last.innings && b.over === last.over && b.legal).length < 6;
  return Array.from({ length: 20 }, (_, i): Dot =>
    i === Math.min(19, target.over) ? 'target'
    : same && i === last.over && bowling ? 'current'
    : same && i <= last.over ? 'done' : 'future');
}

export type StatusIn = {
  target: Target; ended: boolean; locked: boolean; saved: boolean;
  liveOver: number | null; bowled: number; // over being bowled (0-based) and its legal balls, null when none
  breakSecs: number;
};
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** One plain-language sentence describing what the user can do right now. */
export function statusSentence(s: StatusIn): string {
  const t = overLabel(s.target.over);
  const first = s.target.note !== null; // first over of the next innings or match
  if (s.ended) return 'Match complete. Predictions are closed.';
  if (s.saved) return `${t} is locked in. Your result appears when the over ends.`;
  if (s.locked) return `${t} has started, predictions closed. ${first ? 'Wait for the next over.' : `Pick ${overLabel(s.target.over + 1).toLowerCase()}.`}`;
  if (s.breakSecs > 0 && first) {
    return s.target.innings === 1 // over 1 of innings 1 with a note is the next match
      ? `Match complete. Next match starts in ${clock(s.breakSecs)}. Predictions for its over 1 are open.`
      : `Innings break. 2nd innings starts in ${clock(s.breakSecs)}. Predictions for its over 1 are open.`;
  }
  if (s.breakSecs > 0) return `Between overs. ${t} starts in ${clock(s.breakSecs)}. Predictions are open.`;
  if (s.liveOver !== null && s.bowled > 0 && s.bowled < 6) return `${overLabel(s.liveOver)} is being bowled, ${s.bowled} of 6 balls. Predictions for ${t.toLowerCase()} are open until it starts.`;
  return `Predictions for ${t.toLowerCase()} are open until its first ball.`;
}
