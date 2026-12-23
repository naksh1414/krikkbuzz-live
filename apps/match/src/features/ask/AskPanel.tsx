import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, ask, useUser } from '@krik/shared';

const ENDED = ['Who won?', 'Who was the top scorer?', 'Who was the best bowler?', 'How many sixes were hit?'];
const CHIPS = ['Who is the top scorer?', 'How many wickets have fallen?', 'What is the current run rate?', 'Who has the most wickets?', 'How many sixes so far?'];

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return 'Slow down: wait a few seconds before asking again.';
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
  const [aloud, setAloud] = useState(false);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  async function run(question: string) {
    const t = question.trim();
    if (!t || busy) return;
    window.speechSynthesis?.cancel();
    setQ(t); setBusy(true); setError(null); setAnswer(null);
    try {
      const a = await ask(id, t);
      setAnswer(a);
      if (aloud && window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance(a); u.lang = 'en-IN'; window.speechSynthesis.speak(u);
      }
    } catch (err) { setError(explain(err)); }
    setBusy(false);
  }

  const off = !user || busy;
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
        <button className="btn" type="submit" disabled={off || !q.trim()}>{busy ? 'Asking' : 'Ask'}</button>
      </form>
      {'speechSynthesis' in globalThis && (
        <label className="row hint"><input type="checkbox" checked={aloud} onChange={(e) => { setAloud(e.target.checked); if (!e.target.checked) window.speechSynthesis.cancel(); }} /> Read answer aloud</label>
      )}
      <div aria-live="polite" aria-busy={busy}>
        {busy && <div className="answer stack-sm" role="status"><span className="muted">Thinking</span><span className="skeleton" style={{ width: '90%' }} /><span className="skeleton" style={{ width: '60%' }} /></div>}
        {answer && (busyMsg ? <p className="alert warn">{answer}</p> : <p className="answer">{answer}</p>)}
      </div>
      {error && <p role="alert" className="alert error">{error}</p>}
    </section>
  );
}
