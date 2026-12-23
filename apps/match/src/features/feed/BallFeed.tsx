import { memo, useEffect, useMemo, useRef, useState, type AnimationEvent } from 'react';
import type { Ball } from '@krik/shared';
import { Empty } from '../ui/Empty';
import { summaryKey, type Summary } from '../match/derive';
import { ballKind, ballLabel, ballWords } from './ball';

type Over = { key: string; over: number; runs: number; wickets: number; balls: Ball[] };
type Com = Record<number, string>;

const SHOWN = 12;
const QUOTE = 'M7 7h4v4c0 3-1.5 5-4 6M15 7h4v4c0 3-1.5 5-4 6';
const done = (e: AnimationEvent<HTMLElement>) => e.currentTarget.classList.remove('ball-in');
const same = (b: Ball) => `${b.cycle}-${b.innings}-${b.over}`;

function SummaryCard({ s, hot }: { s: Summary; hot: boolean }) {
  return (
    <div className={`ov-sum ball-in${hot ? ' hot' : ''}`} onAnimationEnd={done}>
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={QUOTE} /></svg>
      <div><p className="ov-sum-h">Commentator&apos;s over summary <span className="chip neutral">{s.source === 'ai' ? 'AI' : 'Auto'}</span></p><p>{s.text}</p></div>
    </div>
  );
}

type GroupProps = { o: Over; com: Com; first: number; sum?: Summary; hot: boolean };
const Group = memo(function Group({ o, com, first, sum, hot }: GroupProps) {
  return (
    <li className="ov-group">
      <div className="ov-head">
        <span className="ov-no">Over {o.over + 1}</span>
        <span className="ov-chips" aria-hidden="true">{o.balls.map((b) => <i key={b.seq} className={`mini ${ballKind(b)}`}>{ballLabel(b)}</i>)}</span>
        <span className="ov-tot num">{o.runs} run{o.runs === 1 ? '' : 's'}{o.wickets ? ` · ${o.wickets} wkt` : ''}</span>
      </div>
      {sum && <SummaryCard s={sum} hot={hot} />}
      <ol className="rail">
        {[...o.balls].reverse().map((b) => {
          const k = ballKind(b), text = com[b.seq] ?? b.commentary;
          return (
            <li key={b.seq} className={`fr hl-${k}${b.seq > first ? ` ball-in${k === 'six' || k === 'four' ? ` glow-${k}` : ''}` : ''}`} onAnimationEnd={done}>
              <span className="fr-n num">{b.over}.{b.ballInOver}</span>
              <span className={`bubble ${k}`} role="img" aria-label={ballWords(b)}>{ballLabel(b)}</span>
              <div className="fr-t">
                <p className="what">{b.bowler} to {b.batter}, {ballWords(b)}</p>
                {text && <p className="comment">{text}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </li>
  );
}, (a, b) => a.o.key === b.o.key && a.o.balls.length === b.o.balls.length && a.sum === b.sum && a.hot === b.hot && a.first === b.first
  && a.o.balls.every((x) => a.com[x.seq] === b.com[x.seq]));

export function BallFeed({ balls, commentary, summaries, hotKey }: { balls: Ball[]; commentary: Com; summaries: Summary[]; hotKey: string | null }) {
  const first = useRef(balls.at(-1)?.seq ?? 0); // balls present at mount are not "new"
  const top = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = top.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [balls.length > 0]);
  const overs = useMemo(() => {
    const m = new Map<string, Over>();
    for (const b of balls) {
      const key = same(b);
      const o = m.get(key) ?? { key, over: b.over, runs: 0, wickets: 0, balls: [] };
      o.runs += b.runsBat + b.extras; o.wickets += b.wicket ? 1 : 0; o.balls.push(b);
      m.set(key, o);
    }
    return [...m.values()].slice(-SHOWN).reverse();
  }, [balls]);
  const sums = useMemo(() => new Map(summaries.map((s) => [summaryKey(s), s])), [summaries]);
  if (!balls.length) return <Empty icon="ball" title="No balls yet">Ball by ball updates appear here as they happen.</Empty>;
  const jump = () => top.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return (
    <>
      <div className="jump-wrap">{away && <button type="button" className="btn sm jump" onClick={jump}>Jump to latest</button>}</div>
      <div ref={top} className="feed-top" />
      <ol className="ov-list" aria-label="Ball by ball">
        {overs.map((o) => <Group key={o.key} o={o} com={commentary} first={first.current} sum={sums.get(o.key)} hot={o.key === hotKey} />)}
      </ol>
    </>
  );
}
