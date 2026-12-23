'use client';
import { useRef, useState, useSyncExternalStore, type ComponentProps, type KeyboardEvent } from 'react';
import { currentScorecard, getBalls, getMatch, getMatches, useAsync, type Ball, type MatchDetail, type MatchSummary, type SocketStatus } from '@krik/shared';
import { AskPanel } from '../ask/AskPanel';
import { BowlingTable } from '../scoreboard/BowlingTable';
import { WormChart } from '../chart/WormChart';
import { ChatPanel } from '../chat/ChatPanel';
import { BallFeed } from '../feed/BallFeed';
import { Scoreboard, type Final } from '../scoreboard/Scoreboard';
import { ScorecardPanel } from '../scorecard/ScorecardPanel';
import { battingSide } from '../scorecard/card';
import { atCrease } from '../scoreboard/crease';
import { currentBowler } from '../scoreboard/bowler';
import { WicketAlert } from './WicketAlert';
import { useBallEffects } from './useBallEffects';
import { useMatchFeed } from './useMatchFeed';

const LIVE_TABS = [['feed', 'Feed'], ['card', 'Scorecard'], ['chat', 'Chat'], ['ask', 'Ask'], ['chart', 'Chart']] as const;
type Tab = (typeof LIVE_TABS)[number][0];
// Completed matches have no ball feed and no chat: scorecards first.
const ENDED_TABS = LIVE_TABS.filter(([k]) => k === 'card' || k === 'ask' || k === 'chart');

type Summary = MatchSummary & { result?: string | null; innings?: Final['totals'] };

const WIDE = '(min-width: 64rem)';
const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia(WIDE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
  () => matchMedia(WIDE).matches,
  () => false,
);

const Skeleton = () => (
  <main className="page stack" aria-busy="true" aria-label="Loading match">
    <span className="skeleton" style={{ height: '9rem', borderRadius: 'var(--r-lg)' }} />
    <span className="skeleton" style={{ height: '2.75rem' }} />
    {[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: '4rem' }} />)}
  </main>
);

export function MatchView({ id }: { id: string }) {
  const matches = useAsync(() => getMatches(), []);
  const detail = useAsync(() => getMatch(id), [id]).data; // squads are optional: the page works without them
  const sum = matches.data?.find((m) => m.id === id) as Summary | undefined;
  if (matches.loading) return <Skeleton />;
  if (matches.data && !sum) {
    return (
      <main className="page">
        <section className="card" aria-label="Match not found">
          <div className="empty"><strong>Match not found</strong><span>There is no match with this link.</span><a className="btn sm" href="/">Back to matches</a></div>
        </section>
      </main>
    );
  }
  return sum?.status === 'completed' ? <Ended id={id} sum={sum} detail={detail} /> : <Live id={id} detail={detail} />;
}

function Live({ id, detail }: { id: string; detail: MatchDetail | null }) {
  const feed = useMatchFeed(id);
  if (feed.loading) return <Skeleton />;
  if (feed.error) {
    return (
      <main className="page">
        <div role="alert" className="alert error stack-sm">
          <span>Could not load the match: {feed.error}</span>
          <button type="button" className="btn secondary sm" onClick={feed.retry}>Retry</button>
        </div>
      </main>
    );
  }
  return <Body id={id} detail={detail} balls={feed.balls} status={feed.status} commentary={feed.commentary} chat={feed.chat} />;
}

/** No socket and no ball history: the scorecard comes from the API, balls are fetched only when the Chart tab opens. */
function Ended({ id, sum, detail }: { id: string; sum: Summary; detail: MatchDetail | null }) {
  const [chart, setChart] = useState(false);
  const hist = useAsync<Ball[]>(() => (chart ? getBalls(id, 0) : Promise.resolve([])), [id, chart]);
  return <Body id={id} detail={detail} sum={sum} balls={hist.data ?? []} status="live" commentary={{}} chat={[]} chartLoading={chart && hist.loading} onTab={(t) => t === 'chart' && setChart(true)} />;
}

type BodyProps = {
  id: string; detail: MatchDetail | null; sum?: Summary; balls: Ball[]; status: SocketStatus;
  commentary: Record<number, string>; chat: ComponentProps<typeof ChatPanel>['live']; chartLoading?: boolean; onTab?: (t: Tab) => void;
};

function Body({ id, detail, sum, balls, status, commentary, chat, chartLoading, onTab }: BodyProps) {
  const ended = !!sum;
  const fx = useBallEffects(balls, !ended);
  const [innPick, setInn] = useState<1 | 2>(2);
  const wide = useWide();
  const tabs = ended ? ENDED_TABS : LIVE_TABS;
  const [picked, setPicked] = useState<Tab>(ended ? 'card' : 'feed');
  const list = useRef<HTMLDivElement>(null);
  const tab = wide && picked === 'feed' ? 'card' : picked; // desktop shows the feed beside the tabs
  const visible = tabs.filter(([k]) => !(wide && k === 'feed'));
  const pick = (k: Tab) => { setPicked(k); onTab?.(k); };

  const shown = ended ? balls.filter((b) => b.innings === innPick) : balls;
  const card = currentScorecard(shown);
  const final: Final | undefined = sum ? { title: sum.title, result: sum.result ?? null, totals: sum.innings ?? [] } : undefined;
  const inn = card ? shown.filter((b) => b.cycle === card.cycle && b.innings === card.innings) : [];
  const now = { bat: ended ? [] : atCrease(inn).flatMap((b) => b.name ?? []), bowl: ended ? null : currentBowler(inn)?.line.name ?? null };
  const nameOf = (n: number) => detail?.teams[battingSide(detail, n)].name;
  function keys(e: KeyboardEvent) {
    const i = visible.findIndex(([k]) => k === tab);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const k = visible[(n + visible.length) % visible.length]![0];
    pick(k);
    list.current?.querySelector<HTMLElement>(`#tab-${k}`)?.focus();
  }

  return (
    <>
      <div className="hero">
        {!ended && status === 'reconnecting' && <p role="status" className="banner">Reconnecting, showing the last known score.</p>}
        <Scoreboard final={final} name={card ? nameOf(card.innings) : undefined} card={card} balls={shown} status={status} event={fx.event} fxRef={fx.ref} onAnimationEnd={fx.onAnimationEnd} />
      </div>
      <main className="page stack main-pad">
        <div className="row-between">
          {ended ? (
            <div className="ctl">
              <a className="btn ghost sm" href="/">Back to matches</a>
              {tab === 'chart' && (
                <div className="row" role="group" aria-label="Innings">
                  {([1, 2] as const).map((n) => (
                    <button key={n} type="button" className={`btn sm${innPick === n ? '' : ' secondary'}`} aria-pressed={innPick === n} onClick={() => setInn(n)}>{nameOf(n) ?? `Innings ${n}`}</button>
                  ))}
                </div>
              )}
            </div>
          ) : <WicketAlert event={fx.event} />}
        </div>
        <div className={`cols${ended ? ' solo' : ''}`}>
          <div ref={list} className="tabs fill" role="tablist" aria-label="Match sections" onKeyDown={keys}>
            {tabs.map(([k, label]) => (
              <button key={k} id={`tab-${k}`} type="button" role="tab" className="tab" hidden={wide && k === 'feed'}
                aria-selected={tab === k} aria-controls={`panel-${k}`} tabIndex={tab === k ? 0 : -1} onClick={() => pick(k)}>{label}</button>
            ))}
          </div>
          {!ended && (
            <div id="panel-feed" role="tabpanel" aria-labelledby="tab-feed" className="feed-panel scroll" hidden={!wide && tab !== 'feed'}>
              <BallFeed balls={shown} commentary={commentary} />
            </div>
          )}
          <div className="side">
            <div id="panel-card" role="tabpanel" aria-labelledby="tab-card" hidden={tab !== 'card'}><ScorecardPanel id={id} live={!ended} balls={balls.length} detail={detail} now={now} active={tab === 'card'} both={ended && wide} /></div>
            {!ended && <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}><ChatPanel id={id} live={chat} active={tab === 'chat'} /></div>}
            <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={tab !== 'ask'}><AskPanel id={id} ended={ended} /></div>
            <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" hidden={tab !== 'chart'}>
              {chartLoading ? <span className="skeleton" style={{ height: '12rem' }} aria-label="Loading chart" /> : <><WormChart balls={shown} card={card} />{card && <BowlingTable inn={inn} />}</>}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
