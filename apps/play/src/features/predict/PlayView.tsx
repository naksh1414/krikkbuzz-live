'use client';
import { currentScorecard, getMatches, useAsync, useMatchSocket, useUser } from '@krik/shared';
import { Leaderboard } from '../board/Leaderboard';
import { History } from './History';
import { PredictionPicker } from './PredictionPicker';
import { nextOver } from './nextOver';
import { useHistory } from './history';

export function PlayView({ id }: { id: string }) {
  const { balls, leaderboard, status } = useMatchSocket(id);
  const user = useUser();
  const [mine, add] = useHistory(id, user?.id);
  const { data: matches } = useAsync(() => getMatches(), []);
  const m = matches?.find((x) => x.id === id);
  const card = currentScorecard(balls);
  const live = !m || m.status === 'live';
  const ended = m?.status === 'completed';
  if (matches && !m) return <section className="card" aria-label="Match not found"><div className="empty"><strong>Match not found</strong><a className="btn sm" href="/">Back to matches</a></div></section>;
  return (
    <div className="stack">
      {status === 'reconnecting' && <p role="status" className="banner">Reconnecting.</p>}
      <header className="card row-between score-strip">
        <div>
          <h1>{m?.title ?? 'Predict the next over'}</h1>
          {!ended && <p className="muted">Predict the runs in the next over</p>}
        </div>
        <div className="row">
          <span className={live ? 'live-tag' : 'live-tag ended'}>{live && <span className="live-dot" />}{live ? 'LIVE' : m.status.toUpperCase()}</span>
          {card && <strong className="num" aria-live="polite" aria-atomic="true">{card.runs}/{card.wickets} <span className="muted">({card.overs})</span></strong>}
        </div>
      </header>
      <div className="cols">
        {ended ? (
          <section className="card stack-sm" aria-label="Predictions closed">
            <p role="status"><strong>This match has ended. Predictions are closed.</strong></p>
            {m.result && <p className="muted">{m.result}</p>}
            <a className="btn sm" href="/play/demo">Play a live match</a>
          </section>
        ) : (
          <div className="stack">
            <PredictionPicker id={id} balls={balls} target={nextOver(balls)} onSaved={add} />
            <History list={mine} balls={balls} />
          </div>
        )}
        <Leaderboard id={id} live={leaderboard} />
      </div>
    </div>
  );
}
