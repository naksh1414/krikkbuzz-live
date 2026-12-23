'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getMatches, useAsync, type MatchSummary } from '@krik/shared';
import { filterMatches, isLive, teamCodes, type Filter } from './filter';

const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'completed', label: 'Completed' }];
const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : null;

function Card({ m }: { m: MatchSummary }) {
  const live = isLive(m);
  const codes = teamCodes(m.title);
  const date = fmtDate(m.startedAt);
  const scores = (m.innings ?? []).map((i, k) => `${codes[k] ?? `Inn ${i.innings}`} ${i.runs}/${i.wickets}`).join(' · ');
  return (
    <li>
      <article className="card card-link stack">
        <div className="row-between">
          {live
            ? <span className="live-tag"><span className="live-dot" />LIVE</span>
            : <span className="badge neutral">Completed</span>}
          <span className="muted">{live ? m.title : date}</span>
        </div>
        {!live && <h3>{m.title}</h3>}
        {live && m.score ? (
          <>
            <p className="num big-score">{m.score.runs}/{m.score.wickets} <span className="muted" style={{ fontSize: 'var(--fs-md)', fontWeight: 500 }}>({m.score.overs} ov)</span></p>
            <p className="muted num">Run rate {m.score.runRate.toFixed(2)}</p>
          </>
        ) : !live && scores ? (
          <p className="num">{scores}</p>
        ) : <p className="muted">Score not available yet</p>}
        {!live && m.result && <p><strong>{m.result}</strong></p>}
        {/* Cross-zone: plain anchors on purpose */}
        <div className="row">
          <a className="btn sm" href={`/match/${m.id}`}>{live ? 'Watch live' : 'View scorecard'}</a>
          {live ? <a className="btn secondary sm" href={`/play/${m.id}`}>Predict</a> : <a className="muted" href={`/match/${m.id}?replay=1`}>Replay</a>}
        </div>
      </article>
    </li>
  );
}

export function MatchList() {
  const { data, error, loading, retry } = useAsync(getMatches, []);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { // restore from URL after hydration
    const p = new URLSearchParams(window.location.search);
    const fp = p.get('f');
    setText(p.get('q') ?? ''); setQ(p.get('q') ?? '');
    if (fp === 'live' || fp === 'completed') setF(fp);
  }, []);
  useEffect(() => { const t = setTimeout(() => setQ(text), 120); return () => clearTimeout(t); }, [text]);
  useEffect(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (f !== 'all') p.set('f', f);
    const s = p.toString();
    window.history.replaceState(null, '', s ? `?${s}` : window.location.pathname);
  }, [q, f]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const bySearch = useMemo(() => filterMatches(data ?? [], q, 'all'), [data, q]);
  const shown = useMemo(() => filterMatches(bySearch, '', f), [bySearch, f]);
  const clear = () => { setText(''); setQ(''); input.current?.focus(); };

  if (loading) {
    return (
      <div className="grid2" aria-busy="true" aria-label="Loading matches">
        <div className="card stack"><span className="skeleton" style={{ width: '30%' }} /><span className="skeleton" style={{ height: '2rem', width: '60%' }} /><span className="skeleton" style={{ width: '45%' }} /></div>
        <div className="card stack"><span className="skeleton" style={{ width: '30%' }} /><span className="skeleton" style={{ height: '2rem', width: '60%' }} /><span className="skeleton" style={{ width: '45%' }} /></div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="alert error row-between" role="alert">
        <span>{error}</span>
        <button type="button" className="btn secondary sm" onClick={retry}>Retry</button>
      </div>
    );
  }
  if (!data?.length) return <div className="empty"><p><strong>No matches right now</strong></p><p>Live games appear here.</p></div>;

  const count = (id: Filter) => filterMatches(bySearch, '', id).length;
  const live = shown.filter(isLive);
  const past = shown.filter((m) => !isLive(m));
  const section = (id: string, title: string, items: MatchSummary[]) => items.length > 0 && (
    <section className="stack" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <ul className="list grid2">{items.map((m) => <Card key={m.id} m={m} />)}</ul>
    </section>
  );

  return (
    <div className="stack">
      <form role="search" className="field" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="match-search">Search matches</label>
        <div className="row-input">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input id="match-search" ref={input} type="text" inputMode="search" placeholder="Search teams or results  ( / )" autoComplete="off" value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') clear(); }} />
          {text && <button type="button" className="btn secondary sm" onClick={clear} aria-label="Clear search">Clear</button>}
        </div>
      </form>
      <div className="row" role="group" aria-label="Filter matches">
        {FILTERS.map(({ id, label }) => (
          <button key={id} type="button" className={f === id ? 'btn sm' : 'btn secondary sm'} aria-pressed={f === id} onClick={() => setF(id)}>
            {label} <span className="num">{count(id)}</span>
          </button>
        ))}
      </div>
      <p className="muted" role="status" aria-live="polite">{shown.length} {shown.length === 1 ? 'match' : 'matches'}</p>
      {shown.length === 0 ? (
        <div className="empty">
          <p><strong>{q ? `No matches for "${q}"` : 'No matches here'}</strong></p>
          <p>Try another team or filter.</p>
          <button type="button" className="btn secondary sm" onClick={() => { clear(); setF('all'); }}>Clear search</button>
        </div>
      ) : (
        <>
          {section('live-h', 'Live now', live)}
          {section('past-h', 'Previous matches', past)}
        </>
      )}
    </div>
  );
}
