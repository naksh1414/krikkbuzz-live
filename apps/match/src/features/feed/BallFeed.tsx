import type { Ball } from '@krik/shared';

const label = (b: Ball) =>
  b.wicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : String(b.runsBat + b.extras);
const kind = (b: Ball) => (b.wicket ? 'wicket' : b.runsBat >= 4 ? 'boundary' : '');

export function BallFeed({ balls, commentary }: { balls: Ball[]; commentary: Record<number, string> }) {
  if (!balls.length) return <p className="muted">No balls yet.</p>;
  const recent = balls.slice(-30).reverse();
  return (
    <ol className="feed" aria-label="Ball by ball" tabIndex={0}>
      {recent.map((b) => (
        <li key={b.seq} className="card ball">
          <span className={`chip num ${kind(b)}`} aria-label={`${label(b)} runs`}>{label(b)}</span>
          <span>
            <span className="num muted">{b.over}.{b.ballInOver}</span> {b.bowler} to {b.batter}
            <br />
            <span>{commentary[b.seq] ?? b.commentary ?? ''}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
