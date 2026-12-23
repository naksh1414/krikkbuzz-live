import { useEffect, useState } from 'react';
import type { FxEvent } from './fx';

/** In-page toast on a live wicket, plus a browser notification when the tab is hidden and the user opted in. */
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
      {perm === 'default' && (
        <button type="button" className="btn secondary sm" onClick={() => void Notification.requestPermission().then(setPerm)}>Enable wicket alerts</button>
      )}
      {toast && <p className="toast" role="status">{toast}</p>}
    </>
  );
}
