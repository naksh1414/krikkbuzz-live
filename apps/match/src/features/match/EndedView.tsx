import { useState, type ReactNode } from 'react';
import { currentScorecard, getBalls, type Ball, type MatchDetail, type MatchSummary, type Side, useAsync } from '@krik/shared';
import { AskPanel } from '../ask/AskPanel';
import { WormChart } from '../chart/WormChart';
import { BowlingTable } from '../scoreboard/BowlingTable';
import { battingSide } from '../scorecard/card';
import { highlights, type Highlights } from '../scorecard/highlights';
import { ScorecardPanel } from '../scorecard/ScorecardPanel';
import { useScorecard } from '../scorecard/useScorecard';
import { InningsSummary } from './InningsSummary';
import { useTabs } from './useTabs';

const TABS = [['card', 'Scorecard'], ['ask', 'Ask'], ['chart', 'Chart']] as const;
type Tab = (typeof TABS)[number][0];
const NO_NOW = { bat: [], bowl: null };

const Check = () => (
  <svg className="win-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" /></svg>
);

const date = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function Hero({ sum, detail }: { sum: MatchSummary; detail: MatchDetail | null }) {
  const teams = detail?.teams ?? sum.teams;
  const sides: Side[] = ['a', 'b'];
  const when = date(sum.startedAt);
  return (
    <section className="card result-hero" aria-label="Result">
      <p className="row-between"><span className="badge neutral">Full time</span>{when && <time className="hint" dateTime={sum.startedAt ?? undefined}>{when}</time>}</p>
      <h1 className="hint">{sum.title}</h1>
      <div className="vs">
        {sides.map((s) => {
          const t = teams?.[s];
          const inn = sum.innings?.find((i) => i.innings === (battingSide(detail, 1) === s ? 1 : 2));
          const won = !!t && !!sum.result?.startsWith(t.name);
          return (
            <div key={s} className={`vs-team${won ? ' won' : ''}`}>
              <p className="vs-code">{won && <Check />}<span>{t?.code ?? s.toUpperCase()}</span>{won && <span className="sr-only"> (winner)</span>}</p>
              <p className="vs-name">{t?.name}</p>
              {inn && <p className="vs-score num"><b>{inn.runs}/{inn.wickets}</b> <small>({inn.overs})</small></p>}
            </div>
          );
        })}
      </div>
      {sum.result && <p className="result-banner">{sum.result}</p>}
    </section>
  );
}

function Stat({ label, h, children }: { label: string; h?: Highlights[keyof Highlights]; children?: ReactNode }) {
  return <div className="card tight stat"><p className="hint">{label}</p>{h ? children : <b>-</b>}</div>;
}

function Highlight({ h, detail }: { h: Highlights; detail: MatchDetail | null }) {
  const code = (s: Side) => detail?.teams[s].code ?? '';
  return (
    <section className="stats" aria-label="Match highlights">
      <Stat label="Top scorer" h={h.scorer}>{h.scorer && <><b>{h.scorer.name}</b><strong className="num">{h.scorer.runs} <small>({h.scorer.balls})</small></strong><span className="hint num">{code(h.scorer.side)} - SR {h.scorer.sr.toFixed(1)}</span></>}</Stat>
      <Stat label="Best bowler" h={h.bowler}>{h.bowler && <><b>{h.bowler.name}</b><strong className="num">{h.bowler.wickets}/{h.bowler.runs}</strong><span className="hint num">{code(h.bowler.side)} - {h.bowler.overs} ov, econ {h.bowler.econ.toFixed(2)}</span></>}</Stat>
      <Stat label="Most sixes" h={h.sixes}>{h.sixes && <><b>{h.sixes.name}</b><strong className="num">{h.sixes.n}</strong><span className="hint">{code(h.sixes.side)}</span></>}</Stat>
      <Stat label="Most fours" h={h.fours}>{h.fours && <><b>{h.fours.name}</b><strong className="num">{h.fours.n}</strong><span className="hint">{code(h.fours.side)}</span></>}</Stat>
    </section>
  );
}

/** Chart tab: ball history is fetched only when it opens. */
function ChartTab({ id, detail }: { id: string; detail: MatchDetail | null }) {
  const [n, setN] = useState<1 | 2>(2);
  const hist = useAsync<Ball[]>(() => getBalls(id, 0), [id]);
  const balls = (hist.data ?? []).filter((b) => b.innings === n);
  const card = currentScorecard(balls);
  const inn = card ? balls.filter((b) => b.cycle === card.cycle) : [];
  return (
    <div className="stack">
      <div className="row" role="group" aria-label="Innings">
        {([1, 2] as const).map((i) => (
          <button key={i} type="button" className={`btn sm${n === i ? '' : ' secondary'}`} aria-pressed={n === i} onClick={() => setN(i)}>{detail?.teams[battingSide(detail, i)].name ?? `Innings ${i}`}</button>
        ))}
      </div>
      {hist.loading ? <span className="skeleton" style={{ height: '12rem' }} aria-label="Loading chart" />
        : hist.error ? <div role="alert" className="alert error stack-sm"><span>Could not load the chart: {hist.error}</span><button type="button" className="btn secondary sm" onClick={hist.retry}>Retry</button></div>
        : <><WormChart balls={balls} card={card} />{card && <BowlingTable inn={inn} />}</>}
    </div>
  );
}

/** Finished match: result summary and scorecards. No socket, no ball feed, no live effects. */
export function EndedView({ id, sum, detail, others }: { id: string; sum: MatchSummary; detail: MatchDetail | null; others: MatchSummary[] }) {
  const sc = useScorecard(id, false, 0);
  const t = useTabs<Tab>(TABS, 'card');
  const h = sc.data ? highlights(sc.data) : null;
  return (
    <main className="page wide stack main-pad">
      <a className="btn ghost sm" href="/">Back to matches</a>
      <Hero sum={sum} detail={detail} />
      {h ? <Highlight h={h} detail={detail} /> : (
        <div className="stats" aria-busy="true" aria-label="Loading highlights">{[0, 1, 2, 3].map((i) => <span key={i} className="skeleton" style={{ height: '5.5rem', borderRadius: 'var(--r-lg)' }} />)}</div>
      )}
      <div ref={t.list} className="tabs fill" role="tablist" aria-label="Match sections" onKeyDown={t.keys}>
        {TABS.map(([k, label]) => (
          <button key={k} id={`tab-${k}`} type="button" role="tab" className="tab" aria-selected={t.tab === k} aria-controls={`panel-${k}`}
            tabIndex={t.tab === k ? 0 : -1} onClick={() => t.set(k)}>{label}</button>
        ))}
      </div>
      <div id="panel-card" role="tabpanel" aria-labelledby="tab-card" hidden={t.tab !== 'card'}><div className="stack"><InningsSummary id={id} sum={sum} detail={detail} /><ScorecardPanel sc={sc} detail={detail} now={NO_NOW} summary /></div></div>
      <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" hidden={t.tab !== 'ask'}><AskPanel id={id} ended /></div>
      <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" hidden={t.tab !== 'chart'}>{t.seen.has('chart') && <ChartTab id={id} detail={detail} />}</div>
      {others.length > 0 && (
        <nav className="stack-sm" aria-label="Other matches">
          <h2 className="hint">Other matches</h2>
          <div className="others">
            {others.map((m) => (
              <a key={m.id} className="card tight card-link" href={`/match/${m.id}`}>
                <b>{m.title}</b>
                <span className="hint">{m.result}</span>
              </a>
            ))}
          </div>
        </nav>
      )}
    </main>
  );
}
