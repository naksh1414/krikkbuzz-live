export const POLL_MS = 5_000;
export const MAX_BACKOFF_MS = 60_000;
export const STALE_DEMO_SEC = 10; // demo bowls every few seconds; live matches pause between overs

/** 5 s normally; doubles per consecutive failure up to 60 s */
export const pollDelay = (failures: number): number => (failures > 0 ? Math.min(POLL_MS * 2 ** (failures - 1), MAX_BACKOFF_MS) : POLL_MS);

export function fmtDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return '–';
  const s = Math.max(0, Math.round(sec));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

/** only demo has a steady ball rate, so only demo can be called stale */
export const isStale = (matchId: string, ageSec: number | null): boolean => matchId === 'demo' && ageSec != null && ageSec > STALE_DEMO_SEC;

/** stored over is 0-based; a sixth legal ball completes it */
export function oversLabel(over: number | null, ballInOver: number | null): string {
  if (over == null || ballInOver == null) return '–';
  return ballInOver >= 6 ? `${over + 1}.0` : `${over}.${ballInOver}`;
}

export const pct = (used: number, limit: number): number => (limit > 0 ? Math.min(100, Math.max(0, Math.round((used / limit) * 100))) : 0);

export const fmtTime = (iso: string | null | undefined): string => {
  if (!iso) return '–';
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? '–' : t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

export const fmtUsd = (n: number | null | undefined): string => (n == null ? '–' : `$${n.toFixed(n < 1 ? 4 : 2)}`);

/** 950, 1.2k, 13k, 1.4M */
export function compact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  if (a < 1000) return String(Math.round(n));
  const [v, u] = a < 1e6 ? [n / 1e3, 'k'] : [n / 1e6, 'M'];
  return `${Math.abs(v) < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)}${u}`;
}

/** "just now", "12 s ago", "3 min ago", "2 h ago" */
export function ago(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return '–';
  const s = Math.max(0, Math.round(sec));
  if (s < 2) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

/** SVG polyline points for a sparkline scaled from 0 to the max; nulls leave gaps */
export function sparkPoints(values: (number | null)[], w: number, h: number): string {
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (nums.length < 2) return '';
  const max = Math.max(...nums), min = Math.min(0, ...nums), span = max - min || 1;
  const step = w / (values.length - 1);
  return values.flatMap((v, i) => (v == null ? [] : [`${round1(i * step)},${round1(h - ((v - min) / span) * h)}`])).join(' ');
}
const round1 = (n: number) => Math.round(n * 10) / 10;

/** average latency of only the calls made between two samples */
export function intervalLatency(prev: { calls: number; latencyMsTotal: number } | null | undefined, next: { calls: number; latencyMsTotal: number } | null | undefined): number | null {
  if (!next) return null;
  const dc = next.calls - (prev?.calls ?? 0), dl = next.latencyMsTotal - (prev?.latencyMsTotal ?? 0);
  return dc > 0 && dl >= 0 ? Math.round(dl / dc) : null;
}
