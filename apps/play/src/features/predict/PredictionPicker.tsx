'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, predict, useUser, type Bucket } from '@krik/shared';
import type { Target } from './nextOver';

const BUCKETS: Bucket[] = ['0-5', '6-10', '11+'];

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 409) return 'You already predicted this over.';
  if (e instanceof ApiError && e.status === 423) return 'Locked: this over has started.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to predict.';
  return e instanceof Error ? e.message : 'Could not save prediction';
}

export function PredictionPicker({ id, target }: { id: string; target: Target }) {
  const user = useUser();
  const [done, setDone] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = target ? `${target.innings}-${target.over}` : '';
  useEffect(() => { setDone(null); setLocked(false); setError(null); }, [key]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target) return;
    const bucket = new FormData(e.currentTarget).get('bucket') as Bucket | null;
    if (!bucket) return;
    setBusy(true); setError(null);
    try {
      await predict(id, { innings: target.innings, over: target.over, bucket });
      setDone(bucket);
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) setLocked(true);
      setError(explain(err));
    }
    setBusy(false);
  }

  if (!target) return <section className="card"><p className="muted">Waiting for the match to start.</p></section>;
  const disabled = locked || done !== null || busy || !user;
  return (
    <form className="card" onSubmit={submit}>
      <fieldset className="picker" disabled={disabled}>
        <legend><h2>Runs in over {target.over + 1}</h2></legend>
        {BUCKETS.map((b) => (
          <label key={b} className="choice">
            <input type="radio" name="bucket" value={b} required />
            <span className="num">{b}</span>
          </label>
        ))}
      </fieldset>
      {!user && <p className="muted"><a href="/login">Log in</a> to predict.</p>}
      {done && <p role="status">Prediction saved: {done}.</p>}
      {locked && <p role="status" className="muted">Locked.</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <button className="btn" type="submit" disabled={disabled}>Lock in</button>
      <p className="muted">10 points exact, 3 for the neighbouring bucket.</p>
    </form>
  );
}
