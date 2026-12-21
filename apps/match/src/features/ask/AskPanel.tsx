'use client';
import { useState, type FormEvent } from 'react';
import { ask, useUser } from '@krik/shared';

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
    try { setAnswer(await ask(id, question)); } catch (err) { setError(err instanceof Error ? err.message : 'Failed'); }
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
      <div aria-live="polite">{answer && <p>{answer}</p>}</div>
      {error && <p role="alert" className="alert">{error}</p>}
    </section>
  );
}
