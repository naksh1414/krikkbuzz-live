'use client';
import { useState, type FormEvent } from 'react';
import { login, saveSession, signup } from '@krik/shared';

// Same-origin path from ?next= or the page we came from; never loops back to auth pages.
function target(): string {
  const ok = (p: string) => p.startsWith('/') && !p.startsWith('//') && !/^\/(login|signup)/.test(p);
  const next = new URLSearchParams(location.search).get('next');
  if (next && ok(next)) return next;
  try {
    const r = new URL(document.referrer);
    const p = r.pathname + r.search;
    if (r.origin === location.origin && ok(p)) return p;
  } catch { /* no referrer */ }
  return '/';
}

type Errs = Partial<Record<'name' | 'email' | 'password', string>>;

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const [error, setError] = useState<string | null>(null);
  const [errs, setErrs] = useState<Errs>({});
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const isSignup = mode === 'signup';

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name') ?? '').trim();
    const email = String(f.get('email')).trim();
    const password = String(f.get('password'));
    const v: Errs = {};
    if (isSignup && !name) v.name = 'Enter your name.';
    if (!/^\S+@\S+\.\S+$/.test(email)) v.email = 'Enter a valid email address.';
    if (password.length < 8) v.password = 'Use at least 8 characters.';
    setErrs(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setError(null);
    try {
      saveSession(isSignup ? await signup(email, password, name) : await login(email, password));
      location.assign(target());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setBusy(false);
    }
  }

  const inv = (k: keyof Errs) => ({ 'aria-invalid': errs[k] ? true : undefined, 'aria-describedby': errs[k] ? `${k}-err` : undefined });
  const err = (k: keyof Errs) => errs[k] && <span id={`${k}-err`} className="error">{errs[k]}</span>;

  return (
    <form onSubmit={submit} noValidate className="card stack auth" aria-busy={busy}>
      <div className="stack-sm">
        <h1>{isSignup ? 'Create your account' : 'Log in'}</h1>
        <p className="muted">Chat, predict and climb the leaderboard.</p>
      </div>
      {error && <p role="alert" className="alert error">{error}</p>}
      {isSignup && (
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" name="name" className="input" autoComplete="name" {...inv('name')} />
          {err('name')}
        </div>
      )}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" className="input" autoComplete="email" {...inv('email')} />
        {err('email')}
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <div className="pw">
          <input id="password" name="password" type={show ? 'text' : 'password'} className="input"
            autoComplete={isSignup ? 'new-password' : 'current-password'} {...inv('password')} />
          <button type="button" className="btn ghost sm" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        </div>
        {isSignup && !errs.password && <span className="hint">At least 8 characters.</span>}
        {err('password')}
      </div>
      <button className="btn block" type="submit" disabled={busy}>{busy ? 'Please wait...' : isSignup ? 'Create account' : 'Log in'}</button>
      <p className="muted">
        {isSignup ? <>Have an account? <a href="/login">Log in</a></> : <>New here? <a href="/signup">Create an account</a></>}
      </p>
    </form>
  );
}
