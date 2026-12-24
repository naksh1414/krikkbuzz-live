'use client';
import { currentScorecard, getLeaderboard, getMatches, nextTarget, outcome, outcomeText, useAsync, useMatchSocket, useUser } from '@krik/shared';
import { Leaderboard } from '../board/Leaderboard';
import { History } from './History';
import { PredictionPicker } from './PredictionPicker';
import { useHistory } from './history';

export function PlayView({ id }: { id: string }) {
  const { balls, leaderboard, status, brk } = useMatchSocket(id);
  const user = useUser();
  const [mine, add] = useHistory(id, user?.id);
  const { data: matches } = useAsync(() => getMatches(), []);
  const { data: fetched } = useAsync(() => getLeaderboard(id), [id]);
  const m = matches?.find((x) => x.id === id);
  const card = currentScorecard(balls);
  const target = nextTarget(balls);
  const live = !m || m.status === 'live';
  const ended = m?.status === 'completed';
  const rows = leaderboard.length ? leaderboard : (fetched ?? []);
  const rank = user ? rows.findIndex((r) => r.userId === user.id) : -1;
  const settled = mine.map((p) => ({ p, o: outcome(p, balls) })).find((x) => x.o);
  if (matches && !m) return <section className="card" aria-label="Match not found"><div className="empty"><strong>Match not found</strong><a className="btn sm" href="/">Back to matches</a></div></section>;
  return (
    <div className="stack">
      {status === 'reconnecting' && <p role="status" className="banner">Reconnecting.</p>}
      <header className="card row-between score-strip">
        <div>
          <h1>{m?.title ?? 'Predict the next over'}</h1>
          {m?.teams && <p className="muted">{m.teams.a.name} vs {m.teams.b.name}</p>}
        </div>
        <div className="row">
          <span className={live ? 'live-tag' : 'live-tag ended'}>{live && <span className="live-dot" />}{live ? 'LIVE' : m.status.toUpperCase()}</span>
          {card && <strong className="num" aria-live="polite" aria-atomic="true">{card.runs}/{card.wickets} <span className="muted">({card.overs})</span></strong>}
        </div>
      </header>
      {user && (
        <dl className="card summary" aria-label="Your standing">
          <div><dt>Your points</dt><dd className="num">{rows[rank]?.points ?? 0}</dd></div>
          <div><dt>Your rank</dt><dd className="num">{rank >= 0 ? `#${rank + 1}` : '–'}<small> {rows.length ? `of ${rows.length}` : ''}</small></dd></div>
        </dl>
      )}
      <div className="cols">
        <div className="stack">
          {ended && (
            <section className="card stack-sm" aria-label="Predictions closed">
              <p role="status"><strong>Match complete. Predictions are closed.</strong></p>
              {m?.result && <p className="muted">{m.result}</p>}
              <a className="btn sm" href="/play/demo">Play a live match</a>
            </section>
          )}
          {settled?.o && (
            <p className={`card outcome ${settled.o.status}`} role="status">
              <span className={`chip ${settled.o.status === 'won' ? 'success' : settled.o.status === 'close' ? 'warn' : 'danger'}`}>{settled.o.status === 'won' ? 'Won' : settled.o.status === 'close' ? 'Close' : 'Missed'}</span>
              <span>{outcomeText(settled.p, settled.o)}</span>
            </p>
          )}
          <PredictionPicker id={id} balls={balls} target={target} brk={brk ?? null} ended={!!ended} mine={mine} onSaved={add}
            battingTeam={m?.teams?.[target?.innings === 2 ? 'b' : 'a'].name} />
          <History list={mine} balls={balls} ended={!!ended} />
        </div>
        <Leaderboard id={id} live={rows} />
      </div>
    </div>
  );
}
