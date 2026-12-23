import { useState } from 'react';
import type { Ball, Card } from '@krik/shared';
import { Empty } from '../ui/Empty';

type Over = { over: number; runs: number; wickets: number; total: number };
const W = 320, H = 190, L = 30, R = 30, T = 14, B = 26;

export function overTotals(inn: Ball[]): Over[] {
  const m = new Map<number, Over>();
  for (const b of inn) {
    const o = m.get(b.over) ?? { over: b.over, runs: 0, wickets: 0, total: 0 };
    o.runs += b.runsBat + b.extras; o.wickets += b.wicket ? 1 : 0;
    m.set(b.over, o);
  }
  let t = 0;
  return [...m.values()].sort((a, b) => a.over - b.over).map((o) => ({ ...o, total: (t += o.runs) }));
}

export function WormChart({ balls, card }: { balls: Ball[]; card: Card | null }) {
  const [on, setOn] = useState<number | null>(null);
  const overs = card ? overTotals(balls.filter((b) => b.cycle === card.cycle && b.innings === card.innings)) : [];
  if (!overs.length) return <section className="card" aria-label="Runs per over"><Empty icon="chart" title="No overs yet">The run chart fills in as overs are bowled.</Empty></section>;
  const maxRuns = Math.max(6, ...overs.map((o) => o.runs));
  const maxTotal = Math.max(10, overs.at(-1)!.total);
  const step = (W - L - R) / overs.length;
  const x = (i: number) => L + step * (i + 0.5);
  const yb = (v: number) => T + (H - T - B) * (1 - v / maxRuns);
  const yt = (v: number) => T + (H - T - B) * (1 - v / maxTotal);
  const line = overs.map((o, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${yt(o.total).toFixed(1)}`).join('');
  const sel = on === null ? overs.at(-1)! : overs[on]!;
  return (
    <section className="card tight stack" aria-label="Runs per over">
      <h2>Runs per over</h2>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Bars show runs in each over, the line shows the running total">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line className="grid" x1={L} x2={W - R} y1={yb(maxRuns * f)} y2={yb(maxRuns * f)} />
            <text className="ax" x={L - 4} y={yb(maxRuns * f) + 3} textAnchor="end">{Math.round(maxRuns * f)}</text>
            <text className="ax tot" x={W - R + 4} y={yb(maxRuns * f) + 3}>{Math.round(maxTotal * f)}</text>
          </g>
        ))}
        {overs.map((o, i) => (
          <g key={o.over} tabIndex={0} role="img" aria-label={`Over ${o.over + 1}: ${o.runs} runs, ${o.wickets} wickets, total ${o.total}`}
            onFocus={() => setOn(i)} onMouseEnter={() => setOn(i)} onBlur={() => setOn(null)} onMouseLeave={() => setOn(null)}>
            <rect className="hit" x={x(i) - step / 2} y={T} width={step} height={H - T - B} />
            <rect className={`bar${on === i ? ' on' : ''}`} x={x(i) - step * 0.3} width={step * 0.6} y={yb(o.runs)} height={yb(0) - yb(o.runs)} rx="2" />
            <text className="ax" x={x(i)} y={H - 10} textAnchor="middle">{overs.length > 12 && i % 2 ? '' : o.over + 1}</text>
          </g>
        ))}
        <path className="worm" d={line} />
        {overs.map((o, i) => <circle key={o.over} className={o.wickets ? 'pt wk' : 'pt'} cx={x(i)} cy={yt(o.total)} r={o.wickets ? 4 : 2.5} />)}
      </svg>
      <p className="tip num" aria-hidden="true">Over {sel.over + 1}: <b>{sel.runs}</b> runs{sel.wickets ? `, ${sel.wickets} wkt` : ''} · total <b>{sel.total}</b></p>
      <p className="hint">Bars: runs in the over (left scale). Line: running total (right scale). Red dots: wickets.</p>
      <div className="sr-only"><table>
        <caption>Runs per over</caption>
        <thead><tr><th>Over</th><th>Runs</th><th>Wickets</th><th>Total</th></tr></thead>
        <tbody>{overs.map((o) => <tr key={o.over}><td>{o.over + 1}</td><td>{o.runs}</td><td>{o.wickets}</td><td>{o.total}</td></tr>)}</tbody>
      </table></div>
    </section>
  );
}
