'use client';
import { clearSession, useUser } from './auth';

// Zones are separate apps, so cross-zone links are plain anchors (full navigation).
export function Nav() {
  const user = useUser();
  return (
    <header className="nav">
      <a className="brand" href="/">Krikbuzz</a>
      <nav aria-label="Main">
        <a href="/match/demo">Match</a>
        <a href="/play/demo">Play</a>
        {user?.role === 'admin' && <a href="/admin">Admin</a>}
        {user ? (
          <button type="button" className="link" onClick={() => { clearSession(); location.assign('/'); }}>
            Log out ({user.name})
          </button>
        ) : user === null ? (
          <a href="/login">Log in</a>
        ) : null}
      </nav>
    </header>
  );
}
