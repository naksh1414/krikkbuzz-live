import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, ask, useUser } from '@krik/shared';

const CHIPS = ['Who is the top scorer?', 'How many wickets have fallen?', 'What is the current run rate?', 'Who has the most wickets?', 'How many sixes so far?'];

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return 'Slow down: wait a few seconds before asking again.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to ask.';
  if (e instanceof ApiError && e.status === 400) return 'Ask a shorter question (up to 300 characters).';
  return e instanceof Error ? e.message : 'Could not get an answer';
}

type Recognition = {
  lang: string; interimResults: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const recognitionCtor = () => { const w = window as unknown as SpeechWindow; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };

export function AskPanel({ id }: { id: string }) {
  const user = useUser();
  const [q, setQ] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState(false);
  const [aloud, setAloud] = useState(false);
  const rec = useRef<Recognition | null>(null);
  useEffect(() => { setVoice(!!recognitionCtor()); }, []);
  useEffect(() => () => { rec.current?.stop(); window.speechSynthesis?.cancel(); }, []);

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

  function listen() {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new Ctor();
    r.lang = 'en-IN'; r.interimResults = false;
    r.onresult = (e) => { const t = e.results[0]?.[0]?.transcript; if (t) void run(t); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); setError('Could not hear that. Check the microphone permission and try again.'); };
    rec.current = r; setListening(true); r.start();
  }

  const off = !user || busy;
  const busyMsg = answer?.startsWith('The assistant is busy');
  return (
    <section className="card tight stack" aria-label="Ask the match">
      <h2>Ask the match</h2>
      <div className="chips" role="group" aria-label="Suggested questions">
        {CHIPS.map((c) => <button key={c} type="button" className="chip" disabled={off} onClick={() => void run(c)}>{c}</button>)}
      </div>
      {user === null && <p className="muted"><a href="/login">Log in</a> to ask.</p>}
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void run(q); }} className="row-input">
        <label htmlFor="ask-q" className="sr-only">Question</label>
        <input id="ask-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} disabled={!user} placeholder="Who is the top scorer?" />
        {voice && (
          <button type="button" className="btn secondary" onClick={listen} disabled={off && !listening} aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Ask by voice'}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            {listening ? 'Listening' : ''}
          </button>
        )}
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
