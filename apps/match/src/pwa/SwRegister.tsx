'use client';
import { useEffect } from 'react';

export function SwRegister() {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/match/sw.js', { scope: '/match/' }).catch(() => {});
    }
  }, []);
  return null;
}
