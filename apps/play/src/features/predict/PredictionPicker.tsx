'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, isPending, predict, useCountdown, useUser, type Ball, type Bucket, type Prediction } from '@krik/shared';
import type { Target } from './nextOver';

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];

function explain(e: unknown): string {
  if (isPending(e)) return 'Still saving your prediction, check back in a moment.';
  if (e instanceof ApiError && e.status === 429) return 'Too many attempts. Please wait.';
  if (e instanceof ApiError && e.status === 409) return 'You already predicted this over. One prediction per over.';
  if (e instanceof ApiError && e.status === 423) return 'Over in progress, predictions closed.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to predict.';
  return e instanceof Error ? e.message : 'Could not save your prediction. Try again.';
}

const Lock = () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

export function PredictionPicker({ id, target, balls, onSaved }: { id: string; target: Target; balls: Ball[]; onSaved: (p: Prediction) => void }) {
  const user = useUser();
  const [done, setDone] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [dup, setDup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const [here, setHere] = useState('');
  useEffect(() => setHere(location.pathname + location.search), []); // client only; AuthForm accepts same-origin paths
  const key = target ? `${target.innings}-${target.over}` : '';
  useEffect(() => { setDone(null); setLocked(false); setDup(false); setError(null); }, [key]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target || busy) return;
    const bucket = new FormData(e.currentTarget).get('bucket') as Bucket | null;
    if (!bucket) { setError('Pick a range first.'); return; }
    setBusy(true); setError(null);
    try {
      await predict(id, { innings: target.innings, over: target.over, bucket });
      setDone(bucket);
      onSaved({ innings: target.innings, over: target.over, bucket });
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) setLocked(true);
      if (err instanceof ApiError && err.status === 409 && !isPending(err)) setDup(true);
      if (err instanceof ApiError && err.status === 429 && err.retryAfterSec) startWait(err.retryAfterSec);
      setError(explain(err));
    }
    setBusy(false);
  }

  const last = balls.at(-1);
  const bowled = last ? balls.filter((b) => b.cycle === last.cycle && b.innings === last.innings && b.over === last.over && b.legal).length : 0;
  const shown = bowled >= 6 ? 6 : bowled;

  if (!target) return <section className="card"><div className="empty"><strong>Waiting for the match to start</strong><span>Predictions open with the first ball.</span></div></section>;
  const disabled = locked || dup || done !== null || busy || wait > 0 || !user;
  return (
    <form className="card stack" onSubmit={submit}>
      <div className="row-between">
        <h2>Next over: {target.over + 1}</h2>
        <span className={locked ? 'badge warn' : 'badge'}>{locked ? 'Locked' : 'Open'}</span>
      </div>
      <div>
        <div className="over-bar" role="progressbar" aria-label="Balls bowled this over" aria-valuemin={0} aria-valuemax={6} aria-valuenow={shown}>
          <i style={{ '--p': shown / 6 } as React.CSSProperties} />
        </div>
        <p className="muted hint">Over {target.over}: {shown}/6 balls. Predictions for over {target.over + 1} close when its first ball is bowled.</p>
      </div>
      <fieldset className="picker buckets" disabled={disabled}>
        <legend>How many runs?</legend>
        {BUCKETS.map((b) => (
          <label key={b} className="choice">
            <input type="radio" name="bucket" value={b} />
            <span className="num">{b}</span>
            <small>runs</small>
          </label>
        ))}
      </fieldset>
      <p className="muted hint">10 points for the exact range, 3 for a neighbouring one.</p>
      {!user && <p className="alert">{user === null ? <><a href={`/login${here ? `?next=${encodeURIComponent(here)}` : ''}`}>Log in</a> to make a prediction.</> : 'Checking your session.'}</p>}
      {locked && <p role="status" className="alert warn row"><Lock /> Over in progress, predictions closed.</p>}
      {done && <p role="status" className="alert success">Locked in: {done} runs in over {target.over + 1}. Good luck!</p>}
      {error && !locked && <p role="alert" className="alert error">{error}</p>}
      <button className="btn block" type="submit" disabled={disabled} aria-busy={busy}>{busy ? 'Saving...' : done ? 'Prediction saved' : wait ? `Try again in ${wait}s` : 'Lock in prediction'}</button>
    </form>
  );
}
