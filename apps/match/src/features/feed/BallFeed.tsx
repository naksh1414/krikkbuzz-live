import { useRef, type AnimationEvent } from 'react';
import type { Ball } from '@krik/shared';
import { Empty } from '../ui/Empty';
import { ballKind, ballLabel, ballWords } from './ball';

type Over = { key: string; over: number; runs: number; wickets: number; balls: Ball[] };

const done = (e: AnimationEvent<HTMLElement>) => e.currentTarget.classList.remove('ball-in');

export function BallFeed({ balls, commentary, all = false }: { balls: Ball[]; commentary: Record<number, string>; all?: boolean }) {
  const first = useRef(balls.at(-1)?.seq ?? 0); // balls present at mount are not "new"
  if (!balls.length) return <Empty icon="ball" title="No balls yet">Ball by ball updates appear here as they happen.</Empty>;
  const overs = new Map<string, Over>();
  for (const b of balls) {
    const key = `${b.cycle}-${b.innings}-${b.over}`;
    const o = overs.get(key) ?? { key, over: b.over, runs: 0, wickets: 0, balls: [] };
    o.runs += b.runsBat + b.extras; o.wickets += b.wicket ? 1 : 0; o.balls.push(b);
    overs.set(key, o);
  }
  const recent = [...overs.values()].slice(all ? 0 : -8).reverse();
  return (
    <ol className="feed" aria-label="Ball by ball">
      {recent.map((o) => (
        <li key={o.key} className="over-group">
          <p className="over-sep"><span>Over {o.over + 1}</span><span className="num">{o.runs} runs{o.wickets ? `, ${o.wickets} wkt` : ''}</span></p>
          <ol className="feed">
            {[...o.balls].reverse().map((b) => (
              <li key={b.seq} className={`feed-item${b.wicket ? ' is-wicket' : ''}${b.seq > first.current ? ` ball-in${ballKind(b) === 'six' || ballKind(b) === 'four' ? ` glow-${ballKind(b)}` : ''}` : ''}`} onAnimationEnd={done}>
                <span className="over num">{b.over}.{b.ballInOver}</span>
                <span className={`bubble ${ballKind(b)}`} role="img" aria-label={ballWords(b)}>{ballLabel(b)}</span>
                <div>
                  <p className="what">{b.bowler} to {b.batter}, {ballWords(b)}</p>
                  {(commentary[b.seq] ?? b.commentary) && <p className="comment">{commentary[b.seq] ?? b.commentary}</p>}
                </div>
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
}
