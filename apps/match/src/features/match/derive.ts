import type { Ball } from '@krik/shared';

export const OVERS = 20; // shortcut: T20 only, read it from the match when other formats exist
const BALLS = OVERS * 6;

export type Summary = {
  cycle: number; innings: number; over: number; text: string; runs: number; wickets: number;
  score: { runs: number; wickets: number; overs: string }; source: 'ai' | 'template';
};
export type Break = { cycle: number; innings: number; over: number; until: number; durationMs: number; reason?: 'match_end' };

const sum = (inn: Ball[]) => inn.reduce((n, b) => n + b.runsBat + b.extras, 0);

/** The latest over as six slots: its balls (extras take no slot) plus placeholders for the legal balls still to come. */
export function overSlots(inn: Ball[], reset = false) {
  const last = inn.at(-1);
  const balls = last && !reset ? inn.filter((b) => b.over === last.over) : [];
  return { balls, empty: Math.max(0, 6 - balls.filter((b) => b.legal).length) };
}

/** Target is the first innings total plus one. Null when it is over or no balls are left. */
export function chase(first: number, inn: Ball[]) {
  const left = BALLS - inn.filter((b) => b.legal).length;
  const need = first + 1 - sum(inn);
  return left > 0 ? { target: first + 1, need, left, rrr: need > 0 ? (need * 6) / left : 0 } : null;
}

/** Runs and balls since the last wicket fell. */
export function partnership(inn: Ball[]) {
  const run = inn.slice(inn.map((b) => b.wicket).lastIndexOf(true) + 1);
  return { runs: sum(run), balls: run.filter((b) => b.legal).length };
}

/** Break end in ms. A client clock behind the server would show a longer wait than the break lasts, so cap it. */
export const breakEnd = (until: string, durationMs: number, now: number) => Math.min(Date.parse(until), now + durationMs);

/** Whole seconds left, never negative, as m:ss. */
export function countdown(until: number, now: number) {
  const s = Math.max(0, Math.ceil((until - now) / 1000));
  return { secs: s, label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
}

export const summaryKey = (s: { cycle: number; innings: number; over: number }) => `${s.cycle}-${s.innings}-${s.over}`;

/** Union of summaries, later ones win, deduped by cycle, innings and over. */
export function mergeSummaries(a: Summary[], b: Summary[]): Summary[] {
  const m = new Map<string, Summary>();
  for (const s of [...a, ...b]) m.set(summaryKey(s), s);
  return [...m.values()];
}
