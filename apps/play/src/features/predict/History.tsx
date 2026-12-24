import type { Ball, Prediction } from '@krik/shared';
import { result } from './history';

export function History({ list, balls }: { list: Prediction[]; balls: Ball[] }) {
  if (!list.length) return null;
  return (
    <section className="card" aria-label="Your predictions">
      <h2>Your predictions</h2>
      <ul className="hist">
        {list.slice(0, 5).map((p) => {
          const r = result(p, balls);
          return (
            <li key={`${p.cycle}-${p.innings}-${p.over}`}>
              <span>Innings {p.innings}, over {p.over + 1} <span className="muted">· {p.bucket} runs</span></span>
              <span className={r === null ? 'chip neutral' : r ? 'chip success' : 'chip warn'}>{r === null ? 'Pending' : r ? `+${r}` : '0'}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
