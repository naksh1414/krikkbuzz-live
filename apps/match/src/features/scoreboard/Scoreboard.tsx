import { useEffect, useRef, useState, type AnimationEventHandler, type Ref } from 'react';
import type { Ball, Card, SocketStatus } from '@krik/shared';
import type { FxEvent } from '../match/fx';
import { Celebration } from './Celebration';
import { ballKind, ballLabel, ballWords } from '../feed/ball';
import { atCrease } from './crease';
import { bestBowler, currentBowler, type Figures } from './bowler';

const fig = (f: Figures) => `${f.wickets}/${f.runs} (${f.overs})`;

const STATUS: Record<SocketStatus, string> = { connecting: 'Connecting', live: 'LIVE', reconnecting: 'Offline' };

export type Final = { title: string; result: string | null; totals: { innings: number; runs: number; wickets: number; overs: string }[] };

type Props = {
  final?: Final; name?: string;
  card: Card | null; balls: Ball[]; status: SocketStatus;
  event: (FxEvent & { n: number }) | null; fxRef: Ref<HTMLElement>; onAnimationEnd: AnimationEventHandler<HTMLElement>;
};

export function Scoreboard({ final, name, card, balls, status, event, fxRef, onAnimationEnd }: Props) {
  const inn = card ? balls.filter((b) => b.cycle === card.cycle && b.innings === card.innings) : [];
  const cur = final ? null : currentBowler(inn);
  const best = final ? bestBowler(inn) : null;
  const t = final?.totals.at(-1);
  const score = card ? `${card.runs}/${card.wickets}` : t ? `${t.runs}/${t.wickets}` : '';
  const prev = useRef<string | null>(null);
  const changed = prev.current !== null && prev.current !== score;
  useEffect(() => { prev.current = score; });
  const [live, setLive] = useState<typeof event>(null);
  useEffect(() => { if (event) setLive(event); }, [event]);
  return (
    <section ref={fxRef} onAnimationEnd={onAnimationEnd} className="scoreboard" aria-label="Scoreboard">
      <div className="hero-in">
        <div className="teams">
          <span>{final ? final.title : card ? name ?? `Innings ${card.innings}` : 'Waiting for the first ball'}</span>
          {final ? <span className="live-tag ended">Full time</span> : (
            <span className={`live-tag${status === 'live' ? '' : ' ended'}`}>
              {status === 'live' && <span className="live-dot" />}{STATUS[status]}
            </span>
          )}
        </div>
        {/* polite: the score changes every few seconds and must not interrupt */}
        <p className="scoreboard-main num" aria-live="polite" aria-atomic="true">
          {score ? <span key={score} className={changed ? 'score-tick' : undefined}>{score}</span> : '0/0'}
        </p>
        {final?.result && <p className="result">{final.result}</p>}
        {final && (
          <div className="scoreboard-meta">
            {final.totals.map((t) => <span key={t.innings}>Inn {t.innings} <b className="num">{t.runs}/{t.wickets}</b> ({t.overs})</span>)}
          </div>
        )}
        {final && best && (
          <p className="batters bowler num" aria-label={`Best bowler ${best.name}, ${fig(best)}`}>
            <span>Best bowler <b>{best.name}</b> {fig(best)}</span>
          </p>
        )}
        {card && !final && (
          <>
            <div className="scoreboard-meta"><span>Overs <b>{card.overs}</b></span><span>RR <b>{card.runRate.toFixed(2)}</b></span></div>
            <div className="crease num">
              {atCrease(inn).map((b, i) => {
                const who = b.name ?? 'New batter';
                return (
                  <p key={b.name ?? `new${i}`} className={b.onStrike ? 'on-strike' : undefined}
                    aria-label={`${who}${b.onStrike ? ', on strike' : ''}${b.name ? `, ${b.runs} runs off ${b.balls} balls, strike rate ${b.sr}` : ''}`}>
                    <span className="strike-dot" aria-hidden="true">{b.onStrike ? '\u25CF' : ''}</span>
                    <b>{who}</b>{b.name && <> <strong>{b.runs}</strong> ({b.balls}) <small>SR {b.sr}</small></>}
                  </p>
                );
              })}
            </div>
            {cur && (
              <p className="batters bowler num" aria-label={`Bowler ${cur.line.name}, ${cur.line.overs} overs, ${cur.line.maidens} maidens, ${cur.line.runs} runs, ${cur.line.wickets} wickets, economy ${cur.line.econ}`}>
                <span><b>{cur.line.name}</b> {cur.line.overs}-{cur.line.maidens}-{cur.line.runs}-{cur.line.wickets}</span>
                <span>Econ {cur.line.econ}</span>
                <span>This over {cur.thisOver.map((b) => ballLabel(b)).join(' ')}</span>
              </p>
            )}
            <div className="scoreboard-balls" aria-label="Last six balls">
              <span className="label">Last</span>
              {inn.slice(-6).map((b) => (
                <span key={b.seq} className={`bubble ${ballKind(b)}`} role="img" aria-label={ballWords(b)}>{ballLabel(b)}</span>
              ))}
            </div>
          </>
        )}
      </div>
      {live && <Celebration key={live.n} kind={live.fx} onDone={() => setLive(null)} />}
    </section>
  );
}
