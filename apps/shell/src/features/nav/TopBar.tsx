'use client';
import { usePathname } from 'next/navigation';
import { clearSession, useUser } from '@krik/shared';
import { SearchToggle } from './SearchToggle';

// Zones are separate apps, so every link is a plain anchor (full navigation).
const links = [{ href: '/', label: 'Home' }, { href: '/match/demo', label: 'Match' }, { href: '/play/demo', label: 'Play' }];

export function TopBar() {
  const user = useUser();
  const home = usePathname() === '/';
  return (
    <header className="nav">
      <a className="brand" href="/">Krikbuzz</a>
      <span className="grow" />
      <nav aria-label="Main">
        {links.map((l) => <a key={l.href} className="nav-link" href={l.href}>{l.label}</a>)}
        {user?.role === 'admin' && <a className="nav-link admin-link" href="/admin">Admin</a>}
        {home && <SearchToggle />}
        {user ? (
          <span className="user">
            <span className="avatar" aria-hidden="true">{user.name.slice(0, 2).toUpperCase()}</span>
            <span className="name">{user.name}</span>
            <button type="button" className="btn ghost sm" onClick={() => { clearSession(); location.assign('/'); }}>Log out</button>
          </span>
        ) : user === null ? (
          <>
            <a className="btn ghost sm" href="/login">Log in</a>
            <a className="btn sm" href="/signup">Sign up</a>
          </>
        ) : null}
      </nav>
    </header>
  );
}
