'use client';
import { useEffect, useRef, useState } from 'react';
import { getLeaderboard, useAsync, useUser, type Row } from '@krik/shared';

const medal = ['gold', 'silver', 'bronze'];

export function Leaderboard({ id, live }: { id: string; live: Row[] }) {
  const user = useUser();
  const { data, error, loading, retry } = useAsync(() => getLeaderboard(id), [id]);
  const rows = live.length ? live : (data ?? []);
  const prev = useRef<Map<number, number> | null>(null);
  const [flash, setFlash] = useState<Set<number>>(new Set());
  useEffect(() => {
    const before = prev.current;
    prev.current = new Map(rows.map((r) => [r.userId, r.points]));
    if (!before) return;
    const changed = new Set(rows.filter((r) => before.get(r.userId) !== r.points).map((r) => r.userId));
    if (!changed.size) return;
    setFlash(changed);
    const t = setTimeout(() => setFlash(new Set()), 1300);
    return () => clearTimeout(t);
  }, [rows]);

  return (
    <section className="card flush" aria-label="Leaderboard">
      <div className="lb-title"><h2>Leaderboard</h2></div>
      {loading && !rows.length ? (
        <div className="stack-sm" aria-busy="true" style={{ padding: '0 var(--sp-4) var(--sp-4)' }}>
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className="skeleton" style={{ height: '2.5rem' }} />)}
        </div>
      ) : null}
      {error && !rows.length ? (
        <div role="alert" className="alert error row-between" style={{ margin: '0 var(--sp-4) var(--sp-4)' }}>
          <span>Could not load the leaderboard.</span>
          <button type="button" className="btn secondary sm" onClick={retry}>Retry</button>
        </div>
      ) : null}
      {!loading && !error && !rows.length ? (
        <div className="empty">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></svg>
          <strong>No predictions scored yet</strong>
          <span>Points appear when an over finishes.</span>
        </div>
      ) : null}
      {rows.length ? (
        <div className="lb-scroll">
          <table className="table">
            <thead><tr><th scope="col">#</th><th scope="col">Fan</th><th scope="col" className="r">Points</th></tr></thead>
            <tbody aria-live="polite">
              {rows.map((r, i) => (
                <tr key={r.userId} className={[r.userId === user?.id ? 'me' : '', flash.has(r.userId) ? 'flash' : ''].join(' ').trim()}>
                  <td><span className={`rank ${medal[i] ?? ''}`.trim()}>{i + 1}</span></td>
                  <td><span className="lb-name"><span className="avatar" aria-hidden="true">{r.name.trim().charAt(0).toUpperCase()}</span><span>{r.name}{r.userId === user?.id ? ' (you)' : ''}</span></span></td>
                  <td className="r"><strong className="num">{r.points}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
