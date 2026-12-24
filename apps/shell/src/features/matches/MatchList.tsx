'use client';
import { useEffect, useMemo, useState } from 'react';
import type { MatchSummary } from '@krik/shared';
import { emitQ, Q_EVENT } from '@/features/nav/SearchToggle';
import { usePolledMatches } from './usePolledMatches';
import { filterMatches, isLive, teamCodes, teamNames, winnerIndex, type Filter } from './filter';

const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'completed', label: 'Completed' }];
const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : null;

type Side = { code: string; name: string; score: string | null };
const sidesOf = (m: MatchSummary): Side[] => {
  const names = m.teams ? [m.teams.a.name, m.teams.b.name] : teamNames(m.title);
  const codes = m.teams ? [m.teams.a.code, m.teams.b.code] : teamCodes(m.title);
  return names.map((name, k) => {
    const i = m.innings?.[k];
    return { name, code: codes[k] ?? name, score: i ? `${i.runs}/${i.wickets}` : null };
  });
};

function Sides({ m, win = -1 }: { m: MatchSummary; win?: number }) {
  const sides = sidesOf(m);
  return (
    <ul className="sides">
      {sides.map((t, k) => (
        <li key={t.code} className={k === win ? 'side win' : win >= 0 ? 'side lose' : 'side'}>
          <span className="code" aria-hidden="true">{t.code}</span>
          <span className="tname">{t.name}</span>
          <span className="num tscore">{t.score ?? '–'}</span>
        </li>
      ))}
    </ul>
  );
}

function LiveCard({ m, feature, flash }: { m: MatchSummary; feature: boolean; flash: boolean }) {
  return (
    <li>
      <article className={`${feature ? 'card mcard feature stack' : 'card mcard stack'}`}>
        <div className="row-between">
          <span className="live-tag"><span className="live-dot" />LIVE</span>
          <span className="muted">{m.teams ? m.title : 'Live match'}</span>
        </div>
        {sidesOf(m).length > 0 ? <Sides m={m} /> : <h3>{m.title}</h3>}
        {m.score ? (
          <p className="num meter"><span className={flash ? 'big-score score-flash' : 'big-score'}>{m.score.runs}/{m.score.wickets}</span> <span>{m.score.overs} ov</span> <span>RR {m.score.runRate.toFixed(2)}</span></p>
        ) : <p className="muted">Score not available yet</p>}
        {/* Cross-zone: plain anchors on purpose */}
        <div className="row">
          <a className="btn sm" href={`/match/${m.id}`}>Watch live</a>
          <a className="btn secondary sm" href={`/play/${m.id}`}>Predict</a>
        </div>
      </article>
    </li>
  );
}

function ResultCard({ m }: { m: MatchSummary }) {
  const date = fmtDate(m.startedAt);
  return (
    <li>
      <a className="card card-link mcard stack" href={`/match/${m.id}`}>
        <div className="row-between">
          <span className="badge neutral">Completed</span>
          {date && <span className="muted">{date}</span>}
        </div>
        {sidesOf(m).length > 0 ? <Sides m={m} win={winnerIndex(m.title, m.result)} /> : <h3>{m.title}</h3>}
        <p className="result">{m.result ?? 'Score not available yet'}</p>
        <span className="more">View scorecard <span aria-hidden="true">→</span></span>
      </a>
    </li>
  );
}

export function MatchList() {
  const { data, error, stale, flash, loading, retry } = usePolledMatches();
  const [q, setQ] = useState('');
  const [f, setF] = useState<Filter>('all');

  useEffect(() => { // restore from URL after hydration
    const p = new URLSearchParams(window.location.search);
    const fp = p.get('f');
    setQ(p.get('q') ?? '');
    if (fp === 'live' || fp === 'completed') setF(fp);
  }, []);
  useEffect(() => { // the top-bar search publishes the (debounced) query
    const on = (e: Event) => setQ((e as CustomEvent<string>).detail);
    window.addEventListener(Q_EVENT, on);
    return () => window.removeEventListener(Q_EVENT, on);
  }, []);
  useEffect(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (f !== 'all') p.set('f', f);
    const s = p.toString();
    window.history.replaceState(null, '', s ? `?${s}` : window.location.pathname);
  }, [q, f]);
  const bySearch = useMemo(() => filterMatches(data ?? [], q, 'all'), [data, q]);
  const shown = useMemo(() => filterMatches(bySearch, '', f), [bySearch, f]);
  const clear = () => { setQ(''); emitQ(''); };

  if (loading) {
    return (
      <div className="stack" aria-busy="true" aria-label="Loading matches">
        <div className="card mcard feature stack"><span className="skeleton" style={{ width: '25%' }} /><span className="skeleton" style={{ height: '3rem' }} /><span className="skeleton" style={{ width: '50%' }} /></div>
        <div className="grid3">{[0, 1, 2].map((i) => <div key={i} className="card mcard stack"><span className="skeleton" style={{ width: '30%' }} /><span className="skeleton" style={{ height: '3rem' }} /><span className="skeleton" style={{ width: '60%' }} /></div>)}</div>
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

  return (
    <div className="stack-lg">
      <div className="row-between toolbar">
        <div className="seg" role="group" aria-label="Filter matches">
          {FILTERS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={f === id} onClick={() => setF(id)}>
              {label} <span className="num">{count(id)}</span>
            </button>
          ))}
        </div>
        <p className="muted" role="status" aria-live="polite">{q && `"${q}": `}{shown.length} {shown.length === 1 ? 'match' : 'matches'}{stale && ' · Live scores paused, retrying'}</p>
      </div>
      {shown.length === 0 ? (
        <div className="empty">
          <p><strong>{q ? `No matches for "${q}"` : 'No matches here'}</strong></p>
          <p>Try another team or filter.</p>
          <button type="button" className="btn secondary sm" onClick={() => { clear(); setF('all'); }}>Clear search</button>
        </div>
      ) : (
        <>
          {live.length > 0 && (
            <section className="stack" aria-labelledby="live-h">
              <h2 id="live-h">Live now</h2>
              <ul className="list grid3">{live.map((m, k) => <LiveCard key={m.id} m={m} feature={k === 0} flash={flash.has(m.id)} />)}</ul>
            </section>
          )}
          {past.length > 0 && (
            <section className="stack" aria-labelledby="past-h">
              <h2 id="past-h">Recent results</h2>
              <ul className="list grid3">{past.map((m) => <ResultCard key={m.id} m={m} />)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
