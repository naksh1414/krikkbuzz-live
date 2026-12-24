import { bucketLabel, historyLabel, outcome, type Ball, type Prediction } from '@krik/shared';

const CHIP = { won: ['success', 'Won'], close: ['warn', 'Close'], missed: ['danger', 'Missed'] } as const;

export function History({ list, balls, ended }: { list: Prediction[]; balls: Ball[]; ended?: boolean }) {
  return (
    <section className="card flush" aria-label="Your predictions">
      <div className="lb-title"><h2>Your predictions</h2></div>
      {!list.length ? (
        <div className="empty"><strong>No predictions yet</strong><span>{ended ? 'You made no predictions in this match.' : 'Pick a range above to make your first one.'}</span></div>
      ) : (
        <div className="lb-scroll">
          <table className="table hist-table">
            <thead><tr><th scope="col">Over</th><th scope="col">Pick</th><th scope="col" className="r">Actual</th><th scope="col" className="r">Pts</th><th scope="col">Status</th></tr></thead>
            <tbody>
              {list.slice(0, 10).map((p) => {
                const o = outcome(p, balls);
                const [tone, label] = o ? CHIP[o.status] : ['neutral', 'Pending'];
                return (
                  <tr key={`${p.cycle}-${p.innings}-${p.over}`}>
                    <th scope="row">{historyLabel(p)}</th>
                    <td>{bucketLabel(p.bucket).replace(' runs', '')}</td>
                    <td className="r num">{o ? o.actual : '–'}</td>
                    <td className="r num"><strong>{o ? (o.points ? `+${o.points}` : '0') : '–'}</strong></td>
                    <td><span className={`chip ${tone}`}>{label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
