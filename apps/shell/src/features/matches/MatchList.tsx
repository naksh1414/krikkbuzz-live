'use client';
import { getMatches, useAsync } from '@krik/shared';

export function MatchList() {
  const { data, error, loading, retry } = useAsync(getMatches, []);
  if (loading) return <div className="skeleton" aria-busy="true" aria-label="Loading matches" />;
  if (error) {
    return (
      <div role="alert" className="alert">
        {error} <button type="button" className="btn ghost" onClick={retry}>Retry</button>
      </div>
    );
  }
  if (!data?.length) return <p className="muted">No matches right now.</p>;
  return (
    <ul className="list">
      {data.map((m) => (
        <li key={m.id}>
          {/* Cross-zone: plain anchor on purpose */}
          <a className="card" href={`/match/${m.id}`}>
            <span><strong>{m.title}</strong> <span className="muted">{m.status}</span></span>
            <span className="num">{m.score ? `${m.score.runs}/${m.score.wickets} (${m.score.overs})` : ''}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
