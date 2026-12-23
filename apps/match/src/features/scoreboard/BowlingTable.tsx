import type { Ball } from '@krik/shared';
import { bowlingFigures } from './bowler';

export function BowlingTable({ inn }: { inn: Ball[] }) {
  const rows = bowlingFigures(inn);
  if (!rows.length) return null;
  return (
    <section className="card bowling" aria-label="Bowling">
      <table className="table">
        <thead><tr><th>Bowling</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Econ</th></tr></thead>
        <tbody>
          {rows.map((f) => <tr key={f.name}><td>{f.name}</td><td>{f.overs}</td><td>{f.maidens}</td><td>{f.runs}</td><td>{f.wickets}</td><td>{f.econ}</td></tr>)}
        </tbody>
      </table>
    </section>
  );
}
