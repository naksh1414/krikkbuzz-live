'use client';
import { useEffect, useState } from 'react';
import { tokenStore } from './api';
import type { AuthResult, User } from './types';

const USER_KEY = 'krik_user';

export function saveSession(r: AuthResult): void {
  tokenStore.set(r.token);
  try { localStorage.setItem(USER_KEY, JSON.stringify(r.user)); } catch { /* storage blocked */ }
}

export function clearSession(): void {
  tokenStore.clear();
  try { localStorage.removeItem(USER_KEY); } catch { /* storage blocked */ }
}

function readUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return tokenStore.get() && raw ? (JSON.parse(raw) as User) : null;
  } catch { return null; }
}

/** undefined until read on the client, null when logged out. */
export function useUser(): User | null | undefined {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => { setUser(readUser()); }, []);
  return user;
}
