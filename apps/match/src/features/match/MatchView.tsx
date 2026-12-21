'use client';
import { currentScorecard } from '@krik/shared';
import { AskPanel } from '../ask/AskPanel';
import { ChatPanel } from '../chat/ChatPanel';
import { BallFeed } from '../feed/BallFeed';
import { Scoreboard } from '../scoreboard/Scoreboard';
import { useMatchFeed } from './useMatchFeed';

export function MatchView({ id }: { id: string }) {
  const feed = useMatchFeed(id);
  if (feed.loading) return <div className="skeleton" aria-busy="true" aria-label="Loading match" style={{ minHeight: '12rem' }} />;
  if (feed.error) {
    return (
      <div role="alert" className="alert">
        Could not load the match: {feed.error}{' '}
        <button type="button" className="btn ghost" onClick={feed.retry}>Retry</button>
      </div>
    );
  }
  return (
    <div className="stack">
      {feed.status === 'reconnecting' && <p role="status" className="banner">Reconnecting, showing the last known score.</p>}
      <h1>{feed.status === 'live' && <span className="live-dot" aria-hidden="true" />}Match {id}</h1>
      <div className="grid2">
        <div className="stack">
          <Scoreboard card={currentScorecard(feed.balls)} />
          <BallFeed balls={feed.balls} commentary={feed.commentary} />
        </div>
        <div className="stack">
          <ChatPanel id={id} live={feed.chat} />
          <AskPanel id={id} />
        </div>
      </div>
    </div>
  );
}
