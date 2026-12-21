import type { Card } from '@krik/shared';

export function Scoreboard({ card }: { card: Card | null }) {
  if (!card) return <section className="card" aria-label="Scoreboard"><p className="muted">Waiting for the first ball.</p></section>;
  return (
    <section className="card score" aria-label="Scoreboard">
      <p className="muted">Innings {card.innings}</p>
      {/* polite: score changes every few seconds, must not interrupt */}
      <p className="score-main num" aria-live="polite" aria-atomic="true">
        <span key={`${card.runs}-${card.wickets}`} className="tick">{card.runs}/{card.wickets}</span>
      </p>
      <p className="num"><span className="muted">Overs</span> {card.overs} <span className="muted">Run rate</span> {card.runRate.toFixed(2)}</p>
    </section>
  );
}
