'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, isPending, predict, useCountdown, useUser, type Ball, type Bucket, type OverBreak, type Prediction, type Target } from '@krik/shared';

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];

function explain(e: unknown): string {
  if (isPending(e)) return 'Still saving your prediction, check back in a moment.';
  if (e instanceof ApiError && e.status === 429) return 'Too many attempts. Please wait.';
  if (e instanceof ApiError && e.status === 409) return 'You already predicted this over. One prediction per over.';
  if (e instanceof ApiError && e.status === 423) return 'That over already started, pick the next one.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to predict.';
  return e instanceof Error ? e.message : 'Could not save your prediction. Try again.';
}

const Lock = () => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
);

export function PredictionPicker({ id, target, balls, brk, onSaved }: { id: string; target: Target | null; balls: Ball[]; brk: OverBreak | null; onSaved: (p: Prediction) => void }) {
  const user = useUser();
  const [done, setDone] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [dup, setDup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const [gap, startGap] = useCountdown(); // over, innings or result break still running
  useEffect(() => { if (brk) startGap(Math.max(0, (Date.parse(brk.until) - Date.now()) / 1000)); }, [brk]); // eslint-disable-line react-hooks/exhaustive-deps
  const [here, setHere] = useState('');
  useEffect(() => setHere(location.pathname + location.search), []); // client only; AuthForm accepts same-origin paths
  const key = target ? `${target.cycle}-${target.innings}-${target.over}` : '';
  useEffect(() => { setDone(null); setLocked(false); setDup(false); setError(null); }, [key]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target || busy) return;
    const bucket = new FormData(e.currentTarget).get('bucket') as Bucket | null;
    if (!bucket) { setError('Pick a range first.'); return; }
    setBusy(true); setError(null);
    try {
      const p = await predict(id, { innings: target.innings, over: target.over, bucket });
      setDone(bucket);
      onSaved({ cycle: p.cycle ?? target.cycle, innings: target.innings, over: target.over, bucket });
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
  const brkOn = brk && last && brk.cycle === last.cycle && brk.innings === last.innings && brk.over === last.over && gap > 0;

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
        <p className="muted hint">{last && `Over ${last.over + 1}: ${shown}/6 balls. `}Predictions for over {target.over + 1} close when its first ball is bowled.</p>
      </div>
      {target.note && <p className="alert row">Innings {target.innings}, over {target.over + 1} · {target.note}</p>}
      {brkOn && <p role="status" className="muted hint">{brk.reason === 'match_end' ? 'Next match' : target.note ? 'Starts' : 'Next over'} in <strong className="num">{Math.floor(gap / 60)}:{String(gap % 60).padStart(2, '0')}</strong></p>}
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
      {locked && <p role="status" className="alert warn row"><Lock /> That over already started, pick the next one.</p>}
      {done && <p role="status" className="alert success">Locked in: {done} runs in over {target.over + 1}. Good luck!</p>}
      {error && !locked && <p role="alert" className="alert error">{error}</p>}
      <button className="btn block" type="submit" disabled={disabled} aria-busy={busy}>{busy ? 'Saving...' : done ? 'Prediction saved' : wait ? `Try again in ${wait}s` : 'Lock in prediction'}</button>
    </form>
  );
}
