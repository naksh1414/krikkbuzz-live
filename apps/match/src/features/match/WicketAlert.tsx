import { useEffect, useState } from 'react';
import type { FxEvent } from './fx';

const BELL = 'M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0';
const HINT = { default: 'Enable wicket alerts', granted: 'Wicket alerts are on', denied: 'Wicket alerts are blocked in your browser settings' } as const;

/** Bell button for the hero corner (opt in to browser alerts), plus an in-page toast on a live wicket. */
export function WicketAlert({ event }: { event: (FxEvent & { n: number }) | null }) {
  const [perm, setPerm] = useState<NotificationPermission | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { setPerm('Notification' in window ? Notification.permission : null); }, []);
  useEffect(() => {
    if (event?.fx !== 'fx-wicket') return;
    const msg = `WICKET! ${event.ball.bowler} removes ${event.ball.batter}`;
    setToast(msg);
    if (perm === 'granted' && document.hidden) new Notification(msg, { tag: 'wicket' });
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [event, perm]);
  return (
    <>
      {perm && (
        <button type="button" className="bell" title={HINT[perm]} aria-label={HINT[perm]} aria-pressed={perm === 'granted'}
          disabled={perm !== 'default'} onClick={() => void Notification.requestPermission().then(setPerm)}>
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={BELL} /></svg>
        </button>
      )}
      {toast && <p className="toast" role="status">{toast}</p>}
    </>
  );
}
