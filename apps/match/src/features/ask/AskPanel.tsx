'use client';
import { useState, type FormEvent } from 'react';
import { ApiError, ask, useUser } from '@krik/shared';

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return 'Slow down: wait a few seconds before asking again.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to ask.';
  if (e instanceof ApiError && e.status === 400) return 'Ask a shorter question (up to 300 characters).';
  return e instanceof Error ? e.message : 'Could not get an answer';
}

export function AskPanel({ id }: { id: string }) {
  const user = useUser();
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const question = String(new FormData(e.currentTarget).get('q')).trim();
    if (!question) return;
    setBusy(true); setError(null); setAnswer(null);
    try { setAnswer(await ask(id, question)); } catch (err) { setError(explain(err)); }
    setBusy(false);
  }

  return (
    <section className="card" aria-label="Ask the match">
      <h2>Ask the match</h2>
      {user ? (
        <form onSubmit={submit} className="row-input">
          <label htmlFor="ask-q" className="sr-only">Question</label>
          <input id="ask-q" name="q" maxLength={300} required placeholder="Who is the top scorer?" />
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Asking' : 'Ask'}</button>
        </form>
      ) : (
        <p className="muted"><a href="/login">Log in</a> to ask.</p>
      )}
      <div aria-live="polite">{answer && <p className="answer" ref={(el) => el?.scrollIntoView({ block: 'nearest' })}>{answer}</p>}</div>
      {error && <p role="alert" className="alert">{error}</p>}
    </section>
  );
}
