import { useEffect, useRef, type AnimationEventHandler, type Ref } from 'react';
import type { Ball, Card, SocketStatus } from '@krik/shared';
import { ballKind, ballLabel, ballWords } from '../feed/ball';
import { currentBatters } from './batters';

const STATUS: Record<SocketStatus, string> = { connecting: 'Connecting', live: 'LIVE', reconnecting: 'Offline' };

type Props = {
  card: Card | null; balls: Ball[]; status: SocketStatus;
  fxRef: Ref<HTMLElement>; onAnimationEnd: AnimationEventHandler<HTMLElement>;
};

export function Scoreboard({ card, balls, status, fxRef, onAnimationEnd }: Props) {
  const inn = card ? balls.filter((b) => b.cycle === card.cycle && b.innings === card.innings) : [];
  const score = card ? `${card.runs}/${card.wickets}` : '';
  const prev = useRef<string | null>(null);
  const changed = prev.current !== null && prev.current !== score;
  useEffect(() => { prev.current = score; });
  return (
    <section ref={fxRef} onAnimationEnd={onAnimationEnd} className="scoreboard" aria-label="Scoreboard">
      <div className="hero-in">
        <div className="teams">
          <span>{card ? `Innings ${card.innings}` : 'Waiting for the first ball'}</span>
          <span className={`live-tag${status === 'live' ? '' : ' ended'}`}>
            {status === 'live' && <span className="live-dot" />}{STATUS[status]}
          </span>
        </div>
        {/* polite: the score changes every few seconds and must not interrupt */}
        <p className="scoreboard-main num" aria-live="polite" aria-atomic="true">
          {card ? <span key={score} className={changed ? 'score-tick' : undefined}>{score}</span> : '0/0'}
        </p>
        {card && (
          <>
            <div className="scoreboard-meta"><span>Overs <b>{card.overs}</b></span><span>RR <b>{card.runRate.toFixed(2)}</b></span></div>
            <p className="batters num">
              {currentBatters(inn).map((b) => <span key={b.name}><b>{b.name}</b> {b.runs} ({b.balls})</span>)}
            </p>
            <div className="scoreboard-balls" aria-label="Last six balls">
              <span className="label">Last</span>
              {inn.slice(-6).map((b) => (
                <span key={b.seq} className={`bubble ${ballKind(b)}`} role="img" aria-label={ballWords(b)}>{ballLabel(b)}</span>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
