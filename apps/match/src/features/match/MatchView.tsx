'use client';
import { useRef, useState, useSyncExternalStore, type ComponentProps, type KeyboardEvent } from 'react';
import { currentScorecard, getMatch, getMatches, useAsync, type MatchDetail, type MatchSummary } from '@krik/shared';
import { AskPanel } from '../ask/AskPanel';
import { BowlingTable } from '../scoreboard/BowlingTable';
import { WormChart } from '../chart/WormChart';
import { ChatPanel } from '../chat/ChatPanel';
import { BallFeed } from '../feed/BallFeed';
import { Scoreboard } from '../scoreboard/Scoreboard';
import { ScorecardPanel } from '../scorecard/ScorecardPanel';
import { useScorecard } from '../scorecard/useScorecard';
import { battingSide } from '../scorecard/card';
import { atCrease } from '../scoreboard/crease';
import { currentBowler } from '../scoreboard/bowler';
import { EndedView } from './EndedView';
import { WicketAlert } from './WicketAlert';
import { useBallEffects } from './useBallEffects';
import { useMatchFeed } from './useMatchFeed';

const TABS = [['feed', 'Feed'], ['card', 'Scorecard'], ['chat', 'Chat'], ['ask', 'Ask'], ['chart', 'Chart']] as const;
type Tab = (typeof TABS)[number][0];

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
  const sum = matches.data?.find((m) => m.id === id);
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
  if (sum?.status === 'completed') {
    const others = (matches.data ?? []).filter((m) => m.status === 'completed' && m.id !== id).slice(0, 3);
    return <EndedView id={id} sum={sum} detail={detail} others={others} />;
  }
  return <Live id={id} detail={detail} />;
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
  return <Body id={id} detail={detail} feed={feed} />;
}

function Body({ id, detail, feed }: { id: string; detail: MatchDetail | null; feed: ReturnType<typeof useMatchFeed> }) {
  const { balls, status } = feed;
  const fx = useBallEffects(balls, true);
  const wide = useWide();
  const [picked, setPicked] = useState<Tab>('feed');
  const list = useRef<HTMLDivElement>(null);
  const tab = wide && picked === 'feed' ? 'card' : picked; // desktop shows the feed beside the tabs
  const visible = TABS.filter(([k]) => !(wide && k === 'feed'));
  const sc = useScorecard(id, tab === 'card', balls.length);
  const card = currentScorecard(balls);
  const inn = card ? balls.filter((b) => b.cycle === card.cycle && b.innings === card.innings) : [];
  const now = { bat: atCrease(inn).flatMap((b) => b.name ?? []), bowl: currentBowler(inn)?.line.name ?? null };
  function keys(e: KeyboardEvent) {
    const i = visible.findIndex(([k]) => k === tab);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const k = visible[(n + visible.length) % visible.length]![0];
    setPicked(k);
    list.current?.querySelector<HTMLElement>(`#tab-${k}`)?.focus();
  }

  return (
    <>
      <div className="hero">
        {status === 'reconnecting' && <p role="status" className="banner">Reconnecting, showing the last known score.</p>}
        <Scoreboard name={card ? detail?.teams[battingSide(detail, card.innings)].name : undefined} card={card} balls={balls} status={status} event={fx.event} fxRef={fx.ref} onAnimationEnd={fx.onAnimationEnd} />
      </div>
      <main className="page stack main-pad">
        <div className="row-between"><WicketAlert event={fx.event} /></div>
        <div className="cols">
          <div ref={list} className="tabs fill" role="tablist" aria-label="Match sections" onKeyDown={keys}>
            {TABS.map(([k, label]) => (
              <button key={k} id={`tab-${k}`} type="button" role="tab" className="tab" hidden={wide && k === 'feed'}
                aria-selected={tab === k} aria-controls={`panel-${k}`} tabIndex={tab === k ? 0 : -1} onClick={() => setPicked(k)}>{label}</button>
            ))}
          </div>
          <div id="panel-feed" role="tabpanel" aria-labelledby="tab-feed" className="feed-panel scroll" hidden={!wide && tab !== 'feed'}>
            <BallFeed balls={balls} commentary={feed.commentary} />
          </div>
          <div className="side">
            <div id="panel-card" role="tabpanel" aria-labelledby="tab-card" hidden={tab !== 'card'}><ScorecardPanel sc={sc} detail={detail} now={now} /></div>
            <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}><ChatPanel id={id} live={feed.chat} active={tab === 'chat'} /></div>
            <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={tab !== 'ask'}><AskPanel id={id} /></div>
            <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" hidden={tab !== 'chart'}><WormChart balls={balls} card={card} />{card && <BowlingTable inn={inn} />}</div>
          </div>
        </div>
      </main>
    </>
  );
}
