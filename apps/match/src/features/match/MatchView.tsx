'use client';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type KeyboardEvent } from 'react';
import { currentScorecard, getMatch, getMatches, matchOver, useAsync, type MatchDetail, type MatchSummary } from '@krik/shared';
import { AskPanel } from '../ask/AskPanel';
import { AtCrease } from '../scoreboard/AtCrease';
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
import { MatchEndCard } from './MatchEnd';
import { WicketAlert } from './WicketAlert';
import { useBallEffects } from './useBallEffects';
import { useMatchFeed } from './useMatchFeed';
import { useNow, useOverBreak } from './useOverBreak';
import { chase, countdown, overSlots, partnership } from './derive';

const TABS = [['feed', 'Feed'], ['card', 'Scorecard'], ['chat', 'Chat'], ['ask', 'Ask'], ['chart', 'Chart']] as const;
// Page scroll thresholds (px) for the phone hero: far apart so the shrink itself cannot flip it back.
const COLLAPSE = 240, EXPAND = 40;
type Tab = (typeof TABS)[number][0];

const WIDE = '(min-width: 64rem)';
const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia(WIDE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
  () => matchMedia(WIDE).matches,
  () => false,
);

const useOnline = () => useSyncExternalStore(
  (cb) => { addEventListener('online', cb); addEventListener('offline', cb); return () => { removeEventListener('online', cb); removeEventListener('offline', cb); }; },
  () => navigator.onLine,
  () => true,
);

const Skeleton = () => (
  <main className="page stack" aria-busy="true" aria-label="Loading match">
    <span className="skeleton" style={{ height: '12rem', borderRadius: 'var(--r-lg)' }} />
    <span className="skeleton" style={{ height: '8rem', borderRadius: 'var(--r-lg)' }} />
    <span className="skeleton" style={{ height: '2.75rem', borderRadius: 'var(--r-pill)' }} />
    {[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: '4rem' }} />)}
  </main>
);

export function MatchView({ id }: { id: string }) {
  const matches = useAsync(() => getMatches(), []);
  const detailQ = useAsync(() => getMatch(id), [id]);
  const detail = detailQ.data; // squads are optional: the page works without them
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
  return <Live id={id} detail={detail} refresh={detailQ.retry} />;
}

function Live({ id, detail, refresh }: { id: string; detail: MatchDetail | null; refresh: () => void }) {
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
  return <Body id={id} detail={detail} feed={feed} refresh={refresh} />;
}

const END_TOAST_MS = 8000; // demo has no result pause: the card stays this long over the next match

function Body({ id, detail, feed, refresh }: { id: string; detail: MatchDetail | null; feed: ReturnType<typeof useMatchFeed>; refresh: () => void }) {
  const { balls, status } = feed;
  const cyc = balls.at(-1)?.cycle;
  const seen = useRef(cyc);
  useEffect(() => { // new match on this id: new teams and squads
    if (cyc !== undefined && seen.current !== undefined && seen.current !== cyc) refresh();
    seen.current = cyc;
  }, [cyc, refresh]);
  const fx = useBallEffects(balls, true);
  const wide = useWide();
  const online = useOnline();
  const [picked, setPicked] = useState<Tab>('feed');
  const [compact, setCompact] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const tab = wide && picked === 'feed' ? 'card' : picked; // desktop shows the feed beside the tabs
  const visible = TABS.filter(([k]) => !(wide && k === 'feed'));
  const d = useMemo(() => {
    const card = currentScorecard(balls);
    if (!card) return null;
    const inn = balls.filter((b) => b.cycle === card.cycle && b.innings === card.innings);
    const one = card.innings === 2 ? balls.filter((b) => b.cycle === card.cycle && b.innings === 1) : [];
    const cur = currentBowler(inn);
    return {
      card, inn, bat: atCrease(inn), bowler: cur?.line ?? null, stand: partnership(inn),
      chase: one.length ? chase(one.reduce((n, b) => n + b.runsBat + b.extras, 0), inn) : null,
      now: { bat: atCrease(inn).flatMap((b) => b.name ?? []), bowl: cur?.line.name ?? null },
    };
  }, [balls]);
  const sc = useScorecard(id, tab === 'card', balls.length);
  const over = useOverBreak(id);
  const last = balls.at(-1);
  const brk = over.brk && last && over.brk.cycle === last.cycle && over.brk.innings === last.innings && over.brk.over === last.over ? over.brk : null;
  const now = useNow(!!brk && Date.now() < brk.until);
  const cd = brk ? countdown(brk.until, now) : null;
  const onBreak = brk && cd && cd.secs > 0 ? { label: cd.label, frac: Math.min(1, (brk.until - now) / brk.durationMs) } : null;
  const slots = useMemo(() => overSlots(d?.inn ?? [], !!onBreak), [d, onBreak]);
  const [closed, setClosed] = useState<number | null>(null);
  const end = feed.end ?? (last && detail?.result && matchOver(balls) ? { cycle: last.cycle, result: detail.result, archivedId: `${id}-c${last.cycle}`, at: 0 } : null);
  const endNow = useNow(!!end && !!last && end.cycle !== last.cycle && Date.now() - end.at < END_TOAST_MS); // ticks only until the toast expires
  const showEnd = end && last && closed !== end.cycle && (end.cycle === last.cycle || endNow - end.at < END_TOAST_MS);
  const nextIn = brk?.reason === 'match_end' ? onBreak : null;
  const alert = useMemo(() => <WicketAlert event={fx.event} />, [fx.event]);
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setCompact((c) => (c ? scrollY > EXPAND : scrollY > COLLAPSE))); };
    addEventListener('scroll', on, { passive: true });
    return () => { removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);
  function keys(e: KeyboardEvent) {
    const i = visible.findIndex(([k]) => k === tab);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const k = visible[(n + visible.length) % visible.length]![0];
    setPicked(k);
    list.current?.querySelector<HTMLElement>(`#tab-${k}`)?.focus();
  }
  const card = d?.card ?? null;

  return (
    <main className="live">
      <div className="col-main">
        <a className="btn ghost sm back-link" href="/">&larr; Back to matches</a>
        <div className="hero" data-compact={compact || undefined}>
          {!online ? <p role="status" className="banner">Offline, showing the last saved score.</p> : status === 'reconnecting' && <p role="status" className="banner">Reconnecting, showing the last known score.</p>}
          <Scoreboard team={card ? detail?.teams[battingSide(detail, card.innings)] : undefined} card={card} status={status} chase={d?.chase ?? null}
            slots={slots} brk={nextIn ? null : onBreak} alert={alert}
            end={showEnd ? <MatchEndCard end={end} next={nextIn} onClose={() => setClosed(end.cycle)} /> : null} event={fx.event} fxRef={fx.ref} onAnimationEnd={fx.onAnimationEnd} />
        </div>
        <div className="crease-slot"><AtCrease bat={d?.bat ?? []} bowler={d?.bowler ?? null} stand={d ? d.stand : null} /></div>
        <section id="panel-feed" role="tabpanel" aria-labelledby="tab-feed" className="card flush feedcard" hidden={!wide && tab !== 'feed'}>
          <h2 className="h-sec feed-title">Commentary</h2>
          <div className="feed-scroll">
            <BallFeed balls={balls} commentary={feed.commentary} summaries={over.summaries} hotKey={brk && onBreak ? `${brk.cycle}-${brk.innings}-${brk.over}` : null} />
          </div>
        </section>
      </div>
      <div className="col-side">
        <div ref={list} className="seg" role="tablist" aria-label="Match sections" onKeyDown={keys}>
          {TABS.map(([k, label]) => (
            <button key={k} id={`tab-${k}`} type="button" role="tab" hidden={wide && k === 'feed'}
              aria-selected={tab === k} aria-controls={`panel-${k}`} tabIndex={tab === k ? 0 : -1} onClick={() => setPicked(k)}>{label}</button>
          ))}
        </div>
        <div className="panels">
          <div id="panel-card" role="tabpanel" aria-labelledby="tab-card" hidden={tab !== 'card'}><ScorecardPanel sc={sc} detail={detail} now={d?.now ?? { bat: [], bowl: null }} /></div>
          <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={tab !== 'chat'}><ChatPanel id={id} live={feed.chat} active={tab === 'chat'} /></div>
          <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={tab !== 'ask'}><AskPanel id={id} /></div>
          <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" hidden={tab !== 'chart'}><WormChart balls={balls} card={card} />{d && <BowlingTable inn={d.inn} />}</div>
        </div>
      </div>
    </main>
  );
}
