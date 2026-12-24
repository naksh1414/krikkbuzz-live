import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError, getChat, isPending, sendChat, useAsync, useCountdown, useUser, type ChatMsg } from '@krik/shared';
import { Empty } from '../ui/Empty';

const MAX = 300;
type Fail = { text: string; login?: boolean };

function explain(e: unknown): Fail {
  if (e instanceof ApiError && e.status === 429) return { text: 'Slow down: 5 messages per 10 seconds' };
  if (isPending(e)) return { text: 'Still sending, it will appear shortly.' };
  if (e instanceof ApiError && e.status === 422) return { text: 'That message was blocked. Please keep it friendly.' };
  if (e instanceof ApiError && e.status === 401) return { text: 'Your session ended.', login: true };
  return { text: e instanceof Error ? e.message : 'Could not send' };
}

const time = (at: string) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function ChatPanel({ id, live, active = true }: { id: string; live: ChatMsg[]; active?: boolean }) {
  const user = useUser();
  const history = useAsync(() => getChat(id), [id]);
  const [text, setText] = useState('');
  const [error, setError] = useState<Fail | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, startWait] = useCountdown();
  const log = useRef<HTMLUListElement>(null);
  const stick = useRef(true); // follow new messages unless the reader scrolled up
  const msgs = useMemo(() => {
    const m = new Map<number, ChatMsg>();
    for (const x of [...(history.data ?? []), ...live]) m.set(x.id, x);
    return [...m.values()].sort((a, b) => a.id - b.id).slice(-50);
  }, [history.data, live]);
  useEffect(() => { if (stick.current) log.current?.scrollTo({ top: log.current.scrollHeight }); }, [msgs.length, active]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy || wait) return;
    setBusy(true); setError(null);
    try { await sendChat(id, t); setText(''); stick.current = true; } catch (err) {
      if (err instanceof ApiError && err.status === 429 && err.retryAfterSec) startWait(err.retryAfterSec);
      setError(explain(err));
    }
    setBusy(false);
  }

  return (
    <section className="card tight stack" aria-label="Chat">
      <h2>Fan chat</h2>
      {msgs.length === 0 ? (
        <Empty icon="chat" title="No messages yet">Be the first to say something.</Empty>
      ) : (
        <ul
          ref={log} className="chat-log scroll" tabIndex={0} aria-label="Chat messages"
          onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; }}
        >
          {msgs.map((m) => (
            <li key={m.id} className={`msg${m.user.id === user?.id ? ' me' : ''}`}>
              <span className="author">{m.user.id === user?.id ? 'You' : m.user.name} <span className="when num">{time(m.at)}</span></span>
              {m.text}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="alert error">{error.text} {error.login && <a href="/login">Log in again</a>}</p>}
      {user ? (
        <form onSubmit={submit} className="composer stack-sm">
          <div className="row-input">
            <label htmlFor="chat-text" className="sr-only">Message</label>
            <input id="chat-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} autoComplete="off" placeholder="Say something" />
            <button className="btn" type="submit" disabled={busy || wait > 0 || !text.trim()} aria-busy={busy}>{wait ? `Try again in ${wait}s` : 'Send'}</button>
          </div>
          <p className="hint num" aria-live="off">{text.length}/{MAX}</p>
        </form>
      ) : (
        <p className="muted"><a href="/login">Log in</a> to chat.</p>
      )}
    </section>
  );
}
