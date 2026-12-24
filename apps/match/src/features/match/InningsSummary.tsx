import { getSummaries, useAsync, type InningsSummary as Sum, type MatchDetail, type MatchSummary } from '@krik/shared';
import { battingSide } from '../scorecard/card';

const Star = () => (
  <svg className="sum-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" /></svg>
);

/** Per-innings highlights above the scorecards. Hidden when there are none; a failure never blocks the cards. */
export function InningsSummary({ id, sum, detail }: { id: string; sum: MatchSummary; detail: MatchDetail | null }) {
  const q = useAsync<Sum[]>(() => getSummaries(id), [id]);
  if (q.loading) return <div className="sum-grid" aria-busy="true" aria-label="Loading innings summary">{[0, 1].map((i) => <span key={i} className="skeleton" style={{ height: '8rem', borderRadius: 'var(--r-lg)' }} />)}</div>;
  if (q.error) return <div role="alert" className="alert error stack-sm"><span>Could not load the innings summary.</span><button type="button" className="btn secondary sm" onClick={q.retry}>Retry</button></div>;
  if (!q.data?.length) return null;
  return (
    <section className="stack-sm" aria-labelledby="sum-h">
      <h2 id="sum-h" className="hint">Innings summary</h2>
      <div className="sum-grid">
        {q.data.map((s) => {
          const inn = sum.innings?.find((i) => i.innings === s.innings);
          const team = detail?.teams[battingSide(detail, s.innings as 1 | 2)]?.name ?? `Innings ${s.innings}`;
          return (
            <article key={s.innings} className="card tight stack-sm">
              <h3 className="row-between"><span>{team}</span>{inn && <span className="num">{inn.runs}/{inn.wickets}</span>}</h3>
              <ul className="sum-list">{s.highlights.map((h, i) => <li key={i}><Star /><span>{h}</span></li>)}</ul>
            </article>
          );
        })}
      </div>
    </section>
  );
}
