import type { MatchSummary } from '@krik/shared';

export type Filter = 'all' | 'live' | 'completed';

export const isLive = (m: MatchSummary) => m.status.toLowerCase() === 'live';

export function filterMatches(list: MatchSummary[], q: string, f: Filter): MatchSummary[] {
  const needle = q.trim().toLowerCase();
  return list.filter((m) => {
    if (f !== 'all' && isLive(m) !== (f === 'live')) return false;
    return !needle || `${m.title} ${m.result ?? ''} ${m.status}`.toLowerCase().includes(needle);
  });
}

const code = (t: string) => {
  const w = t.replace(/,.*$/, '').match(/[A-Za-z]+/g) ?? [];
  return (w.length > 1 ? w.map((x) => x[0]).join('') : (w[0] ?? '').slice(0, 3)).toUpperCase();
};

// 'India vs Australia' -> ['IND', 'AUS']; 'South Africa' -> 'SA'; empty when the title has no 'vs'.
export function teamCodes(title: string): string[] {
  const parts = title.split(/\s+vs\.?\s+/i);
  return parts.length === 2 ? parts.map(code) : [];
}
