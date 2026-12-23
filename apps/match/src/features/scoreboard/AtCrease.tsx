import { memo } from 'react';
import type { Bat } from './crease';
import type { Figures } from './bowler';

type Props = { bat: Bat[]; bowler: Figures | null; stand: { runs: number; balls: number } | null };

function AtCreaseView({ bat, bowler, stand }: Props) {
  if (!bat.length && !bowler) return null;
  return (
    <section className="card crease-card num" aria-label="At the crease">
      <h2 className="h-sec">At the crease</h2>
      <div className="cr-row cr-head" aria-hidden="true"><span /><span>Batter</span><span>R</span><span>B</span><span>4s</span><span>6s</span><span>SR</span></div>
      {bat.map((b, i) => (
        <div key={b.name ?? `new${i}`} className={`cr-row${b.onStrike ? ' on-strike' : ''}`}
          aria-label={`${b.name ?? 'New batter'}${b.onStrike ? ', on strike' : ''}${b.name ? `, ${b.runs} runs off ${b.balls} balls, strike rate ${b.sr}` : ''}`}>
          <span className="strike" title={b.onStrike ? 'On strike' : undefined} aria-hidden="true" />
          <b className="cr-name">{b.name ?? 'New batter'}</b>
          {b.name ? <><b className="cr-runs">{b.runs}</b><span>{b.balls}</span><span>{b.fours}</span><span>{b.sixes}</span><span>{b.sr}</span></> : <span className="cr-wait">yet to face</span>}
        </div>
      ))}
      {bowler && (
        <>
        <div className="cr-row cr-head cr-bowl cr-bowl-head" aria-hidden="true"><span /><span>Bowler</span><span>O-M-R-W</span><span>Econ</span></div>
        <div className="cr-row cr-bowl" aria-label={`Bowler ${bowler.name}, ${bowler.overs} overs, ${bowler.maidens} maidens, ${bowler.runs} runs, ${bowler.wickets} wickets, economy ${bowler.econ}`}>
          <span className="cr-ic" aria-hidden="true" />
          <b className="cr-name">{bowler.name}</b>
          <span className="cr-fig">{bowler.overs}-{bowler.maidens}-{bowler.runs}-<b>{bowler.wickets}</b></span>
          <span className="cr-econ"><b>{bowler.econ}</b></span>
        </div>
        </>
      )}
      {stand && <p className="cr-stand">Partnership <b>{stand.runs}</b> ({stand.balls})</p>}
    </section>
  );
}
export const AtCrease = memo(AtCreaseView);
