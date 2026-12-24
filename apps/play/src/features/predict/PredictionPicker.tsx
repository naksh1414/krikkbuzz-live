'use client';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ApiError, BUCKETS, bucketLabel, isPending, ordinal, overLabel, predict, statusSentence, trackerDots, useCountdown, useUser,
  type Ball, type Bucket, type OverBreak, type Prediction, type Target,
} from '@krik/shared';

const HINT: Record<Bucket, string> = { '0-5': 'quiet over', '6-10': 'typical over', '11+': 'big over' };
const DOT_NAME = { done: 'bowled', current: 'being bowled', target: 'your target', future: 'later' } as const;

function explain(e: unknown, over: string): string {
  if (isPending(e)) return 'Still saving your prediction, check back in a moment.';
  if (e instanceof ApiError && e.status === 429) return 'Too many attempts. Please wait.';
  if (e instanceof ApiError && e.status === 409) return `You already predicted ${over.toLowerCase()}`;
  if (e instanceof ApiError && e.status === 423) return 'That over already started, pick the next one';
  if (e instanceof ApiError && e.status === 401) return 'Log in to predict.';
  return e instanceof Error ? e.message : 'Could not save your prediction. Try again.';
}

type Props = { id: string; target: Target | null; balls: Ball[]; brk: OverBreak | null; battingTeam?: string; mine: Prediction[]; ended: boolean; onSaved: (p: Prediction) => void };

export function PredictionPicker({ id, target: base, balls, brk, battingTeam, mine, ended, onSaved }: Props) {
  const user = useUser();
  const [pick, setPick] = useState<Bucket | null>(null);
  const [lockedOver, setLockedOver] = useState<number | null>(null); // over that turned out to be already started
  const [dup, setDup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const [gap, startGap] = useCountdown(); // over, innings or result break still running
  useEffect(() => { if (brk) startGap(Math.max(0, (Date.parse(brk.until) - Date.now()) / 1000)); }, [brk]); // eslint-disable-line react-hooks/exhaustive-deps
  const [here, setHere] = useState('');
  useEffect(() => setHere(location.pathname + location.search), []); // client only; AuthForm accepts same-origin paths
  const key = base ? `${base.cycle}-${base.innings}-${base.over}` : '';
  useEffect(() => { setPick(null); setLockedOver(null); setDup(false); setError(null); }, [key]);

  if (ended) return null;
  if (!base) return <section className="card"><div className="empty"><strong>Waiting for the match to start</strong><span>Predictions open with the first ball.</span></div></section>;
  // after a 423 the target moves on to the next over locally, until the socket catches up
  const moved = lockedOver !== null && base.note === null && base.over < 19;
  const target: Target = moved ? { ...base, over: base.over + 1 } : base;
  const over = overLabel(target.over);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!pick) { setError('Pick a range first.'); return; }
    setBusy(true); setError(null);
    try {
      const p = await predict(id, { innings: target.innings, over: target.over, bucket: pick });
      onSaved({ cycle: p.cycle ?? target.cycle, innings: target.innings, over: target.over, bucket: pick });
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) { setLockedOver(base!.over); setPick(null); }
      if (err instanceof ApiError && err.status === 409 && !isPending(err)) setDup(true);
      if (err instanceof ApiError && err.status === 429 && err.retryAfterSec) startWait(err.retryAfterSec);
      setError(explain(err, over));
    }
    setBusy(false);
  }

  const saved = mine.find((p) => p.cycle === target.cycle && p.innings === target.innings && p.over === target.over);
  const last = balls.at(-1);
  const bowled = last ? Math.min(6, balls.filter((b) => b.cycle === last.cycle && b.innings === last.innings && b.over === last.over && b.legal).length) : 0;
  const brkOn = !!brk && !!last && brk.cycle === last.cycle && brk.innings === last.innings && brk.over === last.over && gap > 0;
  const cantPick = (lockedOver !== null && !moved) || dup || !!saved || busy || wait > 0 || !user;
  const sentence = statusSentence({
    target: lockedOver !== null ? base : target, ended, locked: lockedOver !== null, saved: !!saved,
    liveOver: last && bowled < 6 ? last.over : null, bowled, breakSecs: brkOn ? gap : 0,
  });
  const dots = trackerDots(target, balls);
  const first = target.note !== null;
  const nextMatch = first && target.innings === 1;
  const context = nextMatch ? 'Next match · Over 1' : first ? '2nd innings · Over 1 of 20 · starts after the break' : `${battingTeam ? `${battingTeam} batting · ` : ''}${ordinal(target.innings)} innings`;

  return (
    <form className="card stack predict" onSubmit={submit} aria-labelledby="predict-h">
      <div>
        <p className="eyebrow">Next prediction</p>
        <h2 id="predict-h" className="predict-h">Predict {over} of 20</h2>
        <p className="predict-ctx">{context}</p>
      </div>
      <div>
        <div className="tracker" role="img" aria-label={`Innings tracker: ${over} of 20 is your target, ${dots.filter((d) => d === 'done').length} overs bowled`}>
          {dots.map((d, i) => <i key={i} className={`dot ${d}`} />)}
        </div>
        <ul className="legend" aria-hidden="true">{(['done', 'current', 'target', 'future'] as const).map((d) => <li key={d}><i className={`dot ${d}`} />{DOT_NAME[d]}</li>)}</ul>
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className="status-line">{sentence}</p>
      {lockedOver !== null && moved && <p role="alert" className="alert warn">That over already started, pick the next one</p>}
      {saved ? (
        <div className="confirm" role="status">
          <strong>Locked in: {overLabel(saved.over)} · {bucketLabel(saved.bucket)}</strong>
          <span>Result after the over ends.</span>
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label={`Runs in ${over}`} className="picker buckets">
            {BUCKETS.map((b) => (
              <label key={b} className="choice">
                <input type="radio" name="bucket" value={b} checked={pick === b} disabled={cantPick} onChange={() => setPick(b)} />
                <span className="num">{bucketLabel(b)}</span>
                <small>{HINT[b]}</small>
              </label>
            ))}
          </div>
          <p className="muted hint">Exact bucket +10 points, one bucket away +3.</p>
          {!user ? (
            user === null
              ? <a className="btn block" href={`/login${here ? `?next=${encodeURIComponent(here)}` : ''}`}>Log in to predict</a>
              : <p className="muted" role="status">Checking your session.</p>
          ) : (
            <button className="btn block" type="submit" disabled={cantPick || !pick} aria-busy={busy}>
              {busy ? 'Saving...' : wait ? `Try again in ${wait}s` : pick ? `Lock in ${over} · ${bucketLabel(pick)}` : `Pick a range for ${over}`}
            </button>
          )}
        </>
      )}
      {error && !(lockedOver !== null && moved) && <p role="alert" className="alert error">{error}</p>}
    </form>
  );
}
