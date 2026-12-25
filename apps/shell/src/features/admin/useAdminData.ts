import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, request } from '@krik/shared';
import { intervalLatency, pollDelay } from './format';
import { failed, type Activity, type AiStatus, type Overview, type Soft } from './types';

type Sections = { overview?: Overview; ai?: AiStatus; activity?: Activity };
type Key = keyof Sections;
/** per provider, oldest first: requests used this minute and average latency of calls made since the previous poll */
export type History = Record<string, { minute: number[]; latency: (number | null)[] }>;
const KEEP = 30; // 30 polls = about 2.5 minutes at 5 s

/** One combined request every 5 s while the tab is visible; each section keeps its last good data. */
export function useAdminData(enabled: boolean) {
  const [data, setData] = useState<Sections>({});
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [history, setHistory] = useState<History>({});
  const [denied, setDenied] = useState<401 | 403 | null>(null);
  const [failures, setFailures] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const tickRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!enabled) return;
    let dead = false, running = false, fails = 0, timer: ReturnType<typeof setTimeout> | undefined, ctl: AbortController | undefined;
    let prevAi: AiStatus | undefined;
    const hidden = () => document.visibilityState === 'hidden';
    const schedule = () => {
      clearTimeout(timer);
      if (!dead && !hidden()) timer = setTimeout(tick, pollDelay(fails));
    };
    async function tick() {
      clearTimeout(timer);
      if (dead || hidden()) return;
      if (running) return schedule(); // never overlap requests
      running = true; setBusy(true); ctl = new AbortController();
      try {
        const r = await request<{ [K in Key]: Soft<NonNullable<Sections[K]>> }>('/admin/dashboard?limit=50', { signal: ctl.signal });
        if (dead) return;
        const next: Sections = {}, errs: Partial<Record<Key, string>> = {};
        for (const k of Object.keys(r) as Key[]) {
          const v = r[k];
          if (failed(v)) errs[k] = 'section unavailable';
          else (next as Record<Key, unknown>)[k] = v;
        }
        if (next.ai) {
          const ai = next.ai, before = prevAi;
          setHistory((h) => Object.fromEntries(ai.providers.map((p) => {
            const old = h[p.name] ?? { minute: [], latency: [] };
            const lat = intervalLatency(before?.providers.find((x) => x.name === p.name)?.calls, p.calls);
            return [p.name, { minute: [...old.minute, p.budget?.minute.used ?? 0].slice(-KEEP), latency: [...old.latency, lat].slice(-KEEP) }];
          })));
          prevAi = ai;
        }
        fails = 0;
        setData((d) => ({ ...d, ...next })); setErrors(errs); setFailures(0); setUpdatedAt(Date.now());
      } catch (e) {
        if (dead) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { setDenied(e.status); dead = true; return; } // stop polling
        fails++; setFailures(fails);
      } finally {
        running = false;
        if (!dead) { setBusy(false); schedule(); }
      }
    }
    tickRef.current = () => { fails = 0; void tick(); };
    const wake = () => { if (!hidden()) void tick(); else clearTimeout(timer); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    void tick();
    return () => {
      dead = true; clearTimeout(timer); ctl?.abort();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  }, [enabled]);

  const refresh = useCallback(() => tickRef.current(), []);
  return { data, errors, history, denied, failures, updatedAt, busy, refresh };
}
