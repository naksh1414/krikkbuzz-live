'use client';
import { useCallback, useEffect, useState } from 'react';

type Async<T> = { data: T | null; error: string | null; loading: boolean; retry: () => void };

export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): Async<T> {
  const [s, setS] = useState<{ data: T | null; error: string | null; loading: boolean }>(
    { data: null, error: null, loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setS((p) => ({ ...p, error: null, loading: true }));
    load().then(
      (data) => live && setS({ data, error: null, loading: false }),
      (e: unknown) => live && setS({ data: null, error: e instanceof Error ? e.message : 'Failed', loading: false }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  const retry = useCallback(() => setN((x) => x + 1), []);
  return { ...s, retry };
}
