'use client';
import { useEffect, useRef, useState } from 'react';
import { mergeSummaries, breakEnd, type Break, type Summary } from './derive';

type Frame = { type?: string; cycle: number; innings: number; over: number; until?: string; durationMs?: number; reason?: 'match_end' } & Partial<Summary>;
const isSummary = (s: Partial<Summary>): s is Summary => typeof s.text === 'string' && typeof s.cycle === 'number';

/** Over breaks and commentator summaries. Own socket: unknown frames are the only thing it reads, and a missing endpoint just means no summaries. */
export function useOverBreak(id: string) {
  const [state, set] = useState<{ brk: Break | null; summaries: Summary[] }>({ brk: null, summaries: [] });
  const dead = useRef(false);
  useEffect(() => {
    dead.current = false;
    set({ brk: null, summaries: [] });
    fetch(`/api/matches/${encodeURIComponent(id)}/over-summaries`)
      .then((r) => (r.ok ? r.json() as Promise<{ summaries?: Summary[] }> : null))
      .then((d) => { if (d?.summaries?.length && !dead.current) set((p) => ({ ...p, summaries: mergeSummaries(d.summaries!.filter(isSummary), p.summaries) })); })
      .catch(() => undefined);
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws?matchId=${encodeURIComponent(id)}&since=999999999`);
      ws.onmessage = (e) => {
        let f: Frame;
        try { f = JSON.parse(String(e.data)) as Frame; } catch { return; }
        if (f.type === 'over_break' && f.until && f.durationMs) {
          const brk: Break = { cycle: f.cycle, innings: f.innings, over: f.over, until: breakEnd(f.until, f.durationMs, Date.now()), durationMs: f.durationMs, reason: f.reason };
          set((p) => ({ ...p, brk }));
        } else if (f.type === 'over_summary' && isSummary(f)) {
          set((p) => ({ ...p, summaries: mergeSummaries(p.summaries, [f]) }));
        }
      };
      ws.onclose = () => { if (!dead.current) timer = setTimeout(open, 2000); };
    };
    open();
    return () => { dead.current = true; clearTimeout(timer); ws?.close(); };
  }, [id]);
  return state;
}

/** Ticks once a second while `on`. */
export function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
