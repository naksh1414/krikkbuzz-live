import type { MatchEnd } from '@krik/shared';

/** Result overlay in the hero: sits over the score, so showing or hiding it never moves the page. */
export function MatchEndCard({ end, next, onClose }: { end: Pick<MatchEnd, 'result' | 'archivedId'>; next: { label: string; frac: number } | null; onClose: () => void }) {
  return (
    <div className="m-end" role="status">
      <div className="m-end-in">
        <span className="m-end-tag">Match complete</span>
        <strong className="m-end-res">{end.result}</strong>
        <a className="m-end-link" href={`/match/${encodeURIComponent(end.archivedId)}`}>View scorecard &rarr;</a>
        {next && <span className="m-end-next num">Next match in <b>{next.label}</b><span className="brk-bar"><i style={{ transform: `scaleX(${next.frac})` }} /></span></span>}
      </div>
      <button type="button" className="m-end-x" aria-label="Dismiss" onClick={onClose}>&times;</button>
    </div>
  );
}
