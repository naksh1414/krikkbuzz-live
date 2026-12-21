'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError, getChat, sendChat, useAsync, useUser, type ChatMsg } from '@krik/shared';

function explain(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return 'Slow down: 5 messages per 10 seconds.';
  if (e instanceof ApiError && e.status === 422) return 'Message blocked by moderation.';
  if (e instanceof ApiError && e.status === 401) return 'Log in to chat.';
  return e instanceof Error ? e.message : 'Could not send';
}

export function ChatPanel({ id, live }: { id: string; live: ChatMsg[] }) {
  const user = useUser();
  const history = useAsync(() => getChat(id), [id]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const msgs = useMemo(() => {
    const m = new Map<number, ChatMsg>();
    for (const x of [...(history.data ?? []), ...live]) m.set(x.id, x);
    return [...m.values()].sort((a, b) => a.id - b.id).slice(-50);
  }, [history.data, live]);
  useEffect(() => { document.getElementById('chat-log')?.scrollTo({ top: 1e9 }); }, [msgs.length]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get('text')).trim();
    if (!text) return;
    setBusy(true); setError(null);
    try { await sendChat(id, text); form.reset(); } catch (err) { setError(explain(err)); }
    setBusy(false);
  }

  return (
    <section className="card" aria-label="Chat">
      <h2>Chat</h2>
      <ul id="chat-log" className="chat-log list" tabIndex={0} aria-label="Chat messages">
        {msgs.length === 0 && <li className="muted">No messages yet.</li>}
        {msgs.map((m) => <li key={m.id}><strong>{m.user.name}</strong> {m.text}</li>)}
      </ul>
      {user ? (
        <form onSubmit={submit} className="row-input">
          <label htmlFor="chat-text" className="sr-only">Message</label>
          <input id="chat-text" name="text" maxLength={300} required autoComplete="off" placeholder="Say something" />
          <button className="btn" type="submit" disabled={busy}>Send</button>
        </form>
      ) : (
        <p className="muted"><a href="/login">Log in</a> to chat.</p>
      )}
      {error && <p role="alert" className="alert">{error}</p>}
    </section>
  );
}
