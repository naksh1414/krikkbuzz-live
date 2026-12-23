'use client';
import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { currentScorecard } from '@krik/shared';
import { AskPanel } from '../ask/AskPanel';
import { WormChart } from '../chart/WormChart';
import { ChatPanel } from '../chat/ChatPanel';
import { BallFeed } from '../feed/BallFeed';
import { Scoreboard } from '../scoreboard/Scoreboard';
import { WicketAlert } from './WicketAlert';
import { useBallEffects } from './useBallEffects';
import { useMatchFeed } from './useMatchFeed';

const TABS = [['feed', 'Feed'], ['chat', 'Chat'], ['ask', 'Ask'], ['chart', 'Chart']] as const;
type Tab = (typeof TABS)[number][0];

const WIDE = '(min-width: 64rem)';
const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia(WIDE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
  () => matchMedia(WIDE).matches,
  () => false,
);

export function MatchView({ id }: { id: string }) {
  const feed = useMatchFeed(id);
  const ready = !feed.loading && !feed.error;
  const fx = useBallEffects(feed.balls, ready);
  const wide = useWide();
  const [picked, setPicked] = useState<Tab>('feed');
  const list = useRef<HTMLDivElement>(null);
  const tab = wide && picked === 'feed' ? 'chat' : picked; // desktop shows the feed beside the tabs
  const visible = TABS.filter(([k]) => !(wide && k === 'feed'));

  if (feed.loading) {
    return (
      <main className="page stack" aria-busy="true" aria-label="Loading match">
        <span className="skeleton" style={{ height: '9rem', borderRadius: 'var(--r-lg)' }} />
        <span className="skeleton" style={{ height: '2.75rem' }} />
        {[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: '4rem' }} />)}
      </main>
    );
  }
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

  const card = currentScorecard(feed.balls);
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
        {feed.status === 'reconnecting' && <p role="status" className="banner">Reconnecting, showing the last known score.</p>}
        <Scoreboard card={card} balls={feed.balls} status={feed.status} fxRef={fx.ref} onAnimationEnd={fx.onAnimationEnd} />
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
            <BallFeed balls={feed.balls} commentary={feed.commentary} />
          </div>
          <div className="side">
            <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}><ChatPanel id={id} live={feed.chat} active={tab === 'chat'} /></div>
            <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={tab !== 'ask'}><AskPanel id={id} /></div>
            <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" hidden={tab !== 'chart'}><WormChart balls={feed.balls} card={card} /></div>
          </div>
        </div>
      </main>
    </>
  );
}
