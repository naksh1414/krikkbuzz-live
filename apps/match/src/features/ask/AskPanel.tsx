import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, ask, useCountdown, useUser } from '@krik/shared';

const ENDED = ['Who won?', 'Top scorer?', 'Best bowler?', 'How many sixes?'];
const CHIPS = ['Who is the top scorer?', 'How many wickets have fallen?', 'What is the current run rate?', 'Who has the most wickets?', 'How many sixes so far?'];

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return 'Slow down: you can ask a few questions a minute.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to ask.';
  if (e instanceof ApiError && e.status === 400) return 'Ask a shorter question (up to 300 characters).';
  return e instanceof Error ? e.message : 'Could not get an answer';
}

export function AskPanel({ id, ended = false }: { id: string; ended?: boolean }) {
  const user = useUser();
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const inflight = useRef<AbortController | null>(null);
  const last = useRef(0);
  useEffect(() => () => inflight.current?.abort(), []);

  async function run(question: string) {
    const t = question.trim();
    // ref, not state: a double click lands before the re-render; 1 s cooldown between submits
    if (!t || inflight.current || Date.now() - last.current < 1000) return;
    last.current = Date.now();
    const ctl = (inflight.current = new AbortController());
    setQ(t); setBusy(true); setError(null); setAnswer(null);
    try {
      setAnswer(await ask(id, t, ctl.signal));
    } catch (err) {
      if (ctl.signal.aborted) return;
      if (err instanceof ApiError && err.retryAfterSec) startWait(err.retryAfterSec);
      setError(explain(err));
    } finally {
      if (inflight.current === ctl) { inflight.current = null; setBusy(false); }
    }
  }

  const off = !user || busy || wait > 0;
  const busyMsg = answer?.startsWith('The assistant is busy');
  return (
    <section className="card tight stack" aria-label="Ask the match">
      <h2>Ask the match</h2>
      <div className="chips" role="group" aria-label="Suggested questions">
        {(ended ? ENDED : CHIPS).map((c) => <button key={c} type="button" className="chip" disabled={off} onClick={() => void run(c)}>{c}</button>)}
      </div>
      {user === null && <p className="muted"><a href="/login">Log in</a> to ask.</p>}
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void run(q); }} className="row-input">
        <label htmlFor="ask-q" className="sr-only">Question</label>
        <input id="ask-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} disabled={!user} placeholder={ended ? 'Who won?' : 'Who is the top scorer?'} />
        <button className="btn" type="submit" disabled={off || !q.trim()} aria-busy={busy}>{busy ? 'Asking' : wait ? `Try again in ${wait}s` : 'Ask'}</button>
      </form>
      <div aria-live="polite" aria-busy={busy}>
        {busy && <div className="answer stack-sm" role="status"><span className="muted">Thinking</span><span className="skeleton" style={{ width: '90%' }} /><span className="skeleton" style={{ width: '60%' }} /></div>}
        {answer && (busyMsg ? <p className="alert warn">{answer}</p> : <p className="answer">{answer}</p>)}
      </div>
      {error && <p role="alert" className="alert error">{error}</p>}
    </section>
  );
}
