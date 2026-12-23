'use client';
import { useEffect, useRef, useState } from 'react';

// TopBar and MatchList share the query through one window event ('krik:q'); the URL stays the source on load.
export const Q_EVENT = 'krik:q';
export const emitQ = (q: string) => window.dispatchEvent(new CustomEvent<string>(Q_EVENT, { detail: q }));

export function SearchToggle() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const icon = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(0);
  const textRef = useRef('');
  textRef.current = text;

  useEffect(() => { // restore from URL after hydration
    const q = new URLSearchParams(window.location.search).get('q') ?? '';
    if (q) { setText(q); setOpen(true); }
  }, []);
  useEffect(() => { if (open) input.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    const onQ = (e: Event) => { // cleared elsewhere (empty state): follow it and fold away
      const v = (e as CustomEvent<string>).detail;
      if (v !== textRef.current) { setText(v); if (!v) setOpen(false); }
    };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault(); setOpen(true); input.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener(Q_EVENT, onQ); window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener(Q_EVENT, onQ); window.removeEventListener('keydown', onKey); window.clearTimeout(timer.current); };
  }, []);

  const type = (v: string) => { setText(v); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => emitQ(v), 120); };
  const clear = () => { window.clearTimeout(timer.current); setText(''); emitQ(''); input.current?.focus(); };
  const close = () => { clear(); setOpen(false); icon.current?.focus(); };

  return (
    <form role="search" className="sx" data-open={open} onSubmit={(e) => e.preventDefault()}>
      <button ref={icon} type="button" className="sx-icon" aria-label="Search matches" aria-expanded={open} aria-controls="sx-panel" onClick={() => setOpen(true)}>
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </button>
      <div id="sx-panel" className="sx-panel">
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input ref={input} type="search" inputMode="search" aria-label="Search matches" placeholder="Search teams or results" autoComplete="off" value={text}
          onChange={(e) => type(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') close(); }} />
        {text && <button type="button" className="sx-clear" onClick={clear}>Clear</button>}
        <button type="button" className="sx-close" onClick={close} aria-label="Close search">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
    </form>
  );
}
