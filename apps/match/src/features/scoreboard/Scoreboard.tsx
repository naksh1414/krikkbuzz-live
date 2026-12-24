import { memo, useEffect, useRef, useState, type AnimationEventHandler, type ReactNode, type Ref } from 'react';
import type { Ball, Card, SocketStatus } from '@krik/shared';
import type { FxEvent } from '../match/fx';
import { OVERS, type chase as chaseOf, type overSlots } from '../match/derive';
import { Celebration } from './Celebration';
import { ballKind, ballLabel, ballWords } from '../feed/ball';

const STATUS: Record<SocketStatus, string> = { connecting: 'Connecting', live: 'LIVE', reconnecting: 'Offline' };

type Props = {
  team?: { name: string; code: string };
  card: Card | null; status: SocketStatus;
  chase: ReturnType<typeof chaseOf>; slots: ReturnType<typeof overSlots>;
  brk: { label: string; frac: number } | null;
  alert: ReactNode; end?: ReactNode; // end: match-complete overlay
  event: (FxEvent & { n: number }) | null; fxRef: Ref<HTMLElement>; onAnimationEnd: AnimationEventHandler<HTMLElement>;
};

const Bubble = ({ b }: { b: Ball }) => <span className={`bubble ${ballKind(b)}`} role="img" aria-label={ballWords(b)}>{ballLabel(b)}</span>;

function ScoreboardView({ team, card, status, chase, slots, brk, alert, end, event, fxRef, onAnimationEnd }: Props) {
  const score = card ? `${card.runs}/${card.wickets}` : '0/0';
  const prev = useRef<string | null>(null);
  const changed = prev.current !== null && prev.current !== score;
  useEffect(() => { prev.current = score; });
  const [live, setLive] = useState<typeof event>(null);
  useEffect(() => { if (event) setLive(event); }, [event]);
  return (
    <section ref={fxRef} onAnimationEnd={onAnimationEnd} className="scoreboard" aria-label="Scoreboard">
      <div className={`hero-in${brk ? ' on-break' : ''}`}>
        <div className="h-team">
          {team && <span className="h-code">{team.code}</span>}
          <span className="h-name">{card ? team?.name ?? `Innings ${card.innings}` : 'Waiting for the first ball'}</span>
        </div>
        <div className="h-tags">
          <span className={`live-tag${status === 'live' ? '' : ' ended'}`}>{status === 'live' && <span className="live-dot" />}{STATUS[status]}</span>
          {alert}
        </div>
        {/* polite: the score changes every few seconds and must not interrupt */}
        <p className="scoreboard-main num h-score" aria-live="polite" aria-atomic="true">
          <span key={score} className={changed ? 'score-tick' : undefined}>{score}</span>
        </p>
        {card && (
          <>
            <div className="h-meta num">
              <span><em>Overs </em><b>{card.overs}</b><i>/{OVERS}</i></span>
              <span>RR <b>{card.runRate.toFixed(2)}</b></span>
              {chase && (chase.need > 0
                ? <><span className="need">Need <b>{chase.need}</b> off <b>{chase.left}</b></span><span>RRR <b>{chase.rrr.toFixed(2)}</b></span></>
                : <span className="need">Target reached</span>)}
            </div>
            <div className="h-bar" role="progressbar" aria-label="Overs bowled" aria-valuemin={0} aria-valuemax={OVERS} aria-valuenow={Math.round((card.legalBalls / 6) * 10) / 10}>
              <i style={{ transform: `scaleX(${card.legalBalls / (OVERS * 6)})` }} />
            </div>
            {brk && (
              <div className="h-brk" role="status">
                <span>Over break</span><b className="num"><em>Next over in </em>{brk.label}</b>
                <span className="brk-bar"><i style={{ transform: `scaleX(${brk.frac})` }} /></span>
              </div>
            )}
            <div className="h-over" role="group" aria-label="This over">
              <span className="label">This over</span>
              {slots.balls.map((b) => <Bubble key={b.seq} b={b} />)}
              {Array.from({ length: slots.empty }, (_, i) => <span key={i} className="slot" aria-hidden="true" />)}
            </div>
          </>
        )}
      </div>
      {end}
      {live && <Celebration key={live.n} kind={live.fx} onDone={() => setLive(null)} />}
    </section>
  );
}
export const Scoreboard = memo(ScoreboardView);
