'use client';
import { getNews, useAsync } from '@krik/shared';

const units: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60]];
function ago(iso: string): string {
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  if (Number.isNaN(s)) return '';
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [u, n] of units) if (Math.abs(s) >= n) return rtf.format(Math.round(s / n), u);
  return 'just now';
}

export function NewsSection() {
  const { data, error, loading, retry } = useAsync(() => getNews(8), []);
  return (
    <section className="stack" aria-labelledby="news-h">
      <div className="row-between">
        <h2 id="news-h">Cricket news</h2>
        {data?.source === 'sample' && <span className="badge neutral">Sample headlines</span>}
      </div>
      {loading ? (
        <div className="news-grid" aria-busy="true" aria-label="Loading news">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card stack-sm"><span className="skeleton" style={{ height: '1.25rem' }} /><span className="skeleton" style={{ width: '80%' }} /><span className="skeleton" style={{ width: '40%' }} /></div>
          ))}
        </div>
      ) : error ? (
        <div className="alert error row-between" role="alert">
          <span>Could not load news. {error}</span>
          <button type="button" className="btn secondary sm" onClick={retry}>Retry</button>
        </div>
      ) : !data?.items.length ? (
        <div className="empty"><p><strong>No headlines yet</strong></p><p>Check back soon.</p></div>
      ) : (
        <div className="news-grid">
          {data.items.map((n) => (
            <a key={n.id} className="card card-link news-card" href={n.url} target="_blank" rel="noopener noreferrer">
              <span className="row-between"><span className="badge">{n.source}</span><small>{ago(n.publishedAt)}<span className="sr-only"> (opens in a new tab)</span></small></span>
              <h3>{n.title}</h3>
              <p>{n.summary}</p>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
