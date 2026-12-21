'use client';
import { useState, type FormEvent } from 'react';
import { login, saveSession, signup } from '@krik/shared';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === 'signup';

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email'));
    const password = String(f.get('password'));
    setBusy(true);
    setError(null);
    try {
      saveSession(isSignup ? await signup(email, password, String(f.get('name'))) : await login(email, password));
      location.assign('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card" aria-busy={busy}>
      <h1>{isSignup ? 'Sign up' : 'Log in'}</h1>
      {isSignup && (
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" name="name" autoComplete="name" required />
        </div>
      )}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" minLength={8} required
          autoComplete={isSignup ? 'new-password' : 'current-password'} />
      </div>
      {error && <p role="alert" className="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? 'Please wait' : isSignup ? 'Create account' : 'Log in'}</button>
      <p className="muted">
        {isSignup ? <>Have an account? <a href="/login">Log in</a></> : <>New here? <a href="/signup">Sign up</a></>}
      </p>
    </form>
  );
}
