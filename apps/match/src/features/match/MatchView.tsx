'use client';
import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { currentScorecard, getMatch, getMatches, useAsync, type MatchSummary } from '@krik/shared';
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

const TABS = [['feed', 'Feed'], ['card', 'Scorecard'], ['chat', 'Chat'], ['ask', 'Ask'], ['chart', 'Chart']] as const;
type Tab = (typeof TABS)[number][0];

type Summary = MatchSummary & { result?: string | null; innings?: Final['totals'] };

const WIDE = '(min-width: 64rem)';
const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia(WIDE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
  () => matchMedia(WIDE).matches,
  () => false,
);

export function MatchView({ id }: { id: string }) {
  const feed = useMatchFeed(id);
  const matches = useAsync(() => getMatches(), []);
  const detail = useAsync(() => getMatch(id), [id]).data; // squads are optional: the page works without them
  const sum = matches.data?.find((m) => m.id === id) as Summary | undefined;
  const ended = sum?.status === 'completed';
  const ready = !feed.loading && !feed.error && !matches.loading && !ended;
  const fx = useBallEffects(feed.balls, ready);
  const [innPick, setInn] = useState<1 | 2>(2);
  const wide = useWide();
  const [picked, setPicked] = useState<Tab>('feed');
  const list = useRef<HTMLDivElement>(null);
  const tab = wide && picked === 'feed' ? 'chat' : picked; // desktop shows the feed beside the tabs
  const visible = TABS.filter(([k]) => !(wide && k === 'feed'));

  if (feed.loading || matches.loading) {
    return (
      <main className="page stack" aria-busy="true" aria-label="Loading match">
        <span className="skeleton" style={{ height: '9rem', borderRadius: 'var(--r-lg)' }} />
        <span className="skeleton" style={{ height: '2.75rem' }} />
        {[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: '4rem' }} />)}
      </main>
    );
  }
  if (matches.data && !sum) {
    return (
      <main className="page">
        <section className="card" aria-label="Match not found">
          <div className="empty"><strong>Match not found</strong><span>There is no match with this link.</span><a className="btn sm" href="/">Back to matches</a></div>
        </section>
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

  const shown = ended ? feed.balls.filter((b) => b.innings === innPick) : feed.balls;
  const card = currentScorecard(shown);
  const final: Final | undefined = ended && sum ? { title: sum.title, result: sum.result ?? null, totals: sum.innings ?? [] } : undefined;
  const inn = card ? shown.filter((b) => b.cycle === card.cycle && b.innings === card.innings) : [];
  const now = { bat: ended ? [] : atCrease(inn).flatMap((b) => b.name ?? []), bowl: ended ? null : currentBowler(inn)?.line.name ?? null };
  const nameOf = (n: number) => detail?.teams[battingSide(detail, n)].name;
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
        {!ended && feed.status === 'reconnecting' && <p role="status" className="banner">Reconnecting, showing the last known score.</p>}
        <Scoreboard final={final} name={card ? nameOf(card.innings) : undefined} card={card} balls={shown} status={feed.status} event={fx.event} fxRef={fx.ref} onAnimationEnd={fx.onAnimationEnd} />
      </div>
      <main className="page stack main-pad">
        <div className="row-between">
          {ended ? (
            <div className="ctl">
              <a className="btn ghost sm" href="/">Back to matches</a>
              <div className="row" role="group" aria-label="Innings">
                {([1, 2] as const).map((n) => (
                  <button key={n} type="button" className={`btn sm${innPick === n ? '' : ' secondary'}`} aria-pressed={innPick === n} onClick={() => setInn(n)}>{nameOf(n) ?? `Innings ${n}`}</button>
                ))}
              </div>
            </div>
          ) : <WicketAlert event={fx.event} />}
        </div>
        <div className="cols">
          <div ref={list} className="tabs fill" role="tablist" aria-label="Match sections" onKeyDown={keys}>
            {TABS.map(([k, label]) => (
              <button key={k} id={`tab-${k}`} type="button" role="tab" className="tab" hidden={wide && k === 'feed'}
                aria-selected={tab === k} aria-controls={`panel-${k}`} tabIndex={tab === k ? 0 : -1} onClick={() => setPicked(k)}>{label}</button>
            ))}
          </div>
          <div id="panel-feed" role="tabpanel" aria-labelledby="tab-feed" className="feed-panel scroll" hidden={!wide && tab !== 'feed'}>
            <BallFeed balls={shown} commentary={feed.commentary} all={ended} />
          </div>
          <div className="side">
            <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}><ChatPanel id={id} live={feed.chat} active={tab === 'chat'} closed={ended} /></div>
            <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={tab !== 'ask'}><AskPanel id={id} ended={ended} /></div>
            <div id="panel-card" role="tabpanel" aria-labelledby="tab-card" hidden={tab !== 'card'}><ScorecardPanel id={id} live={!ended} balls={feed.balls.length} detail={detail ?? null} now={now} active={tab === 'card'} /></div>
            <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" hidden={tab !== 'chart'}><WormChart balls={shown} card={card} />{card && <BowlingTable inn={shown.filter((b) => b.cycle === card.cycle && b.innings === card.innings)} />}</div>
          </div>
        </div>
      </main>
    </>
  );
}
