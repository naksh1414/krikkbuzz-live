'use client';
import { getLeaderboard, useAsync, type Row } from '@krik/shared';

export function Leaderboard({ id, live }: { id: string; live: Row[] }) {
  const { data, error, loading, retry } = useAsync(() => getLeaderboard(id), [id]);
  const rows = live.length ? live : (data ?? []);
  return (
    <section className="card" aria-label="Leaderboard">
      <h2>Leaderboard</h2>
      {loading && !rows.length ? <div className="skeleton" aria-busy="true" /> : null}
      {error && !rows.length ? (
        <p role="alert" className="alert">{error} <button type="button" className="btn ghost" onClick={retry}>Retry</button></p>
      ) : null}
      {!loading && !error && !rows.length ? <p className="muted">No points yet.</p> : null}
      {rows.length ? (
        <ol className="board" aria-live="polite">
          {rows.map((r, i) => (
            <li key={r.userId}><span className="num muted">{i + 1}</span> <span>{r.name}</span> <strong className="num">{r.points}</strong></li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
