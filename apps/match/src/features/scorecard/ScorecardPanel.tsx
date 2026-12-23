import { useState, type ReactNode } from 'react';
import type { BatLine, InningsCard, MatchDetail, Team } from '@krik/shared';
import { Empty } from '../ui/Empty';
import { battingSide, fowText, inOrder, marksFor, ROLE } from './card';
import { useScorecard } from './useScorecard';

export type Now = { bat: string[]; bowl: string | null };
type View = number | 'teams';

const Marks = ({ team, name }: { team?: Team; name: string }) => {
  const m = marksFor(team, name);
  return (
    <>
      {m.c && <> <span aria-hidden="true">(c)</span><span className="sr-only"> captain</span></>}
      {m.wk && <> <span aria-hidden="true">(wk)</span><span className="sr-only"> wicketkeeper</span></>}
    </>
  );
};

const Table = ({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) => (
  <div className="tbl-scroll">
    <table className="table sc">
      <caption className="sr-only">{caption}</caption>
      <thead><tr>{head.map((h, i) => <th key={h} scope="col" className={i ? 'r' : undefined}>{h}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);

const num = (n: number, d = 2) => n.toFixed(d);

function Innings({ card, bat, bowl }: { card: InningsCard; bat?: Team; bowl?: Team }) {
  const rows = card.batting.filter((b: BatLine) => b.status !== 'did not bat');
  const x = card.extras;
  const who = bat?.name ?? `Innings ${card.innings}`;
  return (
    <div className="stack">
      <section className="card flush" aria-label={`${who} batting`}>
        <p className="sc-head"><strong>{who}</strong><span className="num"><b>{card.total.runs}/{card.total.wickets}</b> ({card.total.overs} ov) RR {num(card.total.runRate)}</span></p>
        <Table caption={`${who} batting scorecard`} head={['Batter', 'R', 'B', '4s', '6s', 'SR']}>
          {rows.map((b) => (
            <tr key={b.name} className={b.status === 'not out' ? 'no' : undefined}>
              <th scope="row">{b.name}<Marks team={bat} name={b.name} />
                <small>{b.status === 'not out' ? 'not out' : b.dismissal}</small></th>
              <td className="r"><b>{b.runs}</b></td><td className="r">{b.balls}</td><td className="r">{b.fours}</td><td className="r">{b.sixes}</td><td className="r">{num(b.sr)}</td>
            </tr>
          ))}
        </Table>
        <p className="sc-line num">Extras <b>{x.total}</b> (wd {x.wides}, nb {x.noBalls}, b {x.byes}, lb {x.legByes})</p>
        {card.didNotBat.length > 0 && <p className="sc-line">Did not bat: {card.didNotBat.join(', ')}</p>}
      </section>
      <section className="card flush" aria-label={`${bowl?.name ?? 'Opposition'} bowling`}>
        <Table caption={`${bowl?.name ?? 'Opposition'} bowling scorecard`} head={['Bowler', 'O', 'M', 'R', 'W', 'Econ']}>
          {card.bowling.map((b) => (
            <tr key={b.name}>
              <th scope="row">{b.name}<Marks team={bowl} name={b.name} /></th>
              <td className="r">{b.overs}</td><td className="r">{b.maidens}</td><td className="r">{b.runs}</td><td className="r"><b>{b.wickets}</b></td><td className="r">{num(b.econ)}</td>
            </tr>
          ))}
        </Table>
        {card.fallOfWickets.length > 0 && <p className="sc-line num"><b>Fall of wickets</b> {card.fallOfWickets.map(fowText).join(', ')}</p>}
      </section>
    </div>
  );
}

function Squad({ team, now }: { team: Team; now: Now }) {
  return (
    <section className="card flush" aria-label={`${team.name} squad`}>
      <p className="sc-head"><strong>{team.name}</strong><span className="badge neutral">{team.code}</span></p>
      <ol className="squad">
        {inOrder(team.players).map((p) => {
          const bat = now.bat.includes(p.name), bowl = now.bowl === p.name;
          return (
            <li key={p.order} className={bat || bowl ? 'now' : undefined}>
              <span className="num pos">{p.order}</span>
              <span className="who">{p.name}{p.captain && <> <abbr className="badge" title="Captain" aria-label="Captain">C</abbr></>}</span>
              {bat && <span className="badge success">Batting</span>}
              {bowl && <span className="badge warn">Bowling</span>}
              <abbr className="badge neutral" title={ROLE[p.role].long} aria-label={ROLE[p.role].long}>{ROLE[p.role].short}</abbr>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function ScorecardPanel({ id, live, balls, detail, now, active, both = false }: {
  id: string; live: boolean; balls: number; detail: MatchDetail | null; now: Now; active: boolean; both?: boolean;
}) {
  const sc = useScorecard(id, live && active, balls);
  const [pick, setPick] = useState<View | null>(null);
  const cards = sc.data?.innings ?? [];
  if (!sc.data) {
    return sc.error ? (
      <div role="alert" className="alert error stack-sm"><span>Could not load the scorecard: {sc.error}</span>
        <button type="button" className="btn secondary sm" onClick={sc.retry}>Retry</button></div>
    ) : <div className="stack" aria-busy="true" aria-label="Loading scorecard">{[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: '6rem' }} />)}</div>;
  }
  if (!cards.length) return <section className="card"><Empty icon="chart" title="No scorecard yet">Scorecard appears once play starts.</Empty></section>;
  const view = pick ?? cards.at(-1)!.innings;
  const t = detail?.teams;
  const side = (c: InningsCard) => ({ bat: t?.[c.battingTeam], bowl: t?.[c.battingTeam === 'a' ? 'b' : 'a'] });
  const teams = t && (
    <div className="stack">
      <Squad team={t.a} now={now} />
      <Squad team={t.b} now={now} />
    </div>
  );
  return (
    <div className="stack">
      {sc.error && <div role="alert" className="alert warn stack-sm"><span>Showing the last scorecard.</span><button type="button" className="btn secondary sm" onClick={sc.retry}>Retry</button></div>}
      {both ? (
        <>{cards.map((c) => <Innings key={c.innings} card={c} {...side(c)} />)}{teams}</>
      ) : (
        <>
          <div className="row" role="group" aria-label="Scorecard view">
            {cards.map((c) => {
              const code = side(c).bat?.code ?? `Inn ${c.innings}`;
              return <button key={c.innings} type="button" className={`btn sm${view === c.innings ? '' : ' secondary'}`} aria-pressed={view === c.innings} onClick={() => setPick(c.innings)}>{code} {c.total.runs}/{c.total.wickets}</button>;
            })}
            {teams && <button type="button" className={`btn sm${view === 'teams' ? '' : ' secondary'}`} aria-pressed={view === 'teams'} onClick={() => setPick('teams')}>Teams</button>}
          </div>
          {view === 'teams' ? teams : cards.filter((c) => c.innings === view).map((c) => <Innings key={c.innings} card={c} {...side(c)} />)}
        </>
      )}
    </div>
  );
}
