'use client';
import { getMatches, useAsync } from '@krik/shared';

export function MatchList() {
  const { data, error, loading, retry } = useAsync(getMatches, []);
  if (loading) {
    return (
      <div className="grid2" aria-busy="true" aria-label="Loading matches">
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
  return (
    <ul className="list grid2">
      {data.map((m) => {
        const live = m.status.toLowerCase() === 'live';
        return (
          <li key={m.id}>
            <article className="card card-link stack">
              <div className="row-between">
                <span className={live ? 'live-tag' : 'live-tag ended'}>{live && <span className="live-dot" />}{live ? 'LIVE' : m.status.toUpperCase()}</span>
                <span className="muted">{m.title}</span>
              </div>
              {m.score ? (
                <p className="num big-score">{m.score.runs}/{m.score.wickets} <span className="muted" style={{ fontSize: 'var(--fs-md)', fontWeight: 500 }}>({m.score.overs} ov)</span></p>
              ) : <p className="muted">Score not available yet</p>}
              {m.score && <p className="muted num">Run rate {m.score.runRate.toFixed(2)}</p>}
              {/* Cross-zone: plain anchors on purpose */}
              <div className="row">
                <a className="btn sm" href={`/match/${m.id}`}>Watch live</a>
                <a className="btn secondary sm" href={`/play/${m.id}`}>Predict</a>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
