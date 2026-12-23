import { XMLParser } from 'fast-xml-parser';
import type { NewsItem } from './repository.js';

export type NewsResult = { items: NewsItem[]; source: 'live' | 'sample' };
const TTL = 10 * 60_000;
const strip = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const xml = new XMLParser({ processEntities: true, htmlEntities: true });

export const httpFetcher = (url: string) => async (): Promise<string> => {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  return res.text();
};

function parse(body: string, source: string): NewsItem[] {
  const raw = xml.parse(body)?.rss?.channel?.item;
  const list: Record<string, unknown>[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out: NewsItem[] = [];
  for (const i of list) {
    const url = strip(i.link);
    const title = strip(i.title);
    const at = new Date(String(i.pubDate));
    if (!title || !/^https?:\/\//i.test(url) || isNaN(+at)) continue;
    out.push({ id: strip(i.guid) || url, title, summary: strip(i.description).slice(0, 200), url, source, publishedAt: at.toISOString() });
  }
  return out;
}

export class NewsService {
  private cache: { items: NewsItem[]; at: number } | null = null;
  constructor(
    private fetchFeed: () => Promise<string>,
    private sample: (limit: number) => Promise<NewsItem[]>,
    private source: string,
    private now: () => number = Date.now,
  ) {}

  async get(limit: number): Promise<NewsResult> {
    if (!this.cache || this.now() - this.cache.at >= TTL) {
      try {
        const items = parse(await this.fetchFeed(), this.source);
        if (items.length) this.cache = { items, at: this.now() };
      } catch { /* keep stale cache if any */ }
    }
    if (this.cache) return { items: this.cache.items.slice(0, limit), source: 'live' };
    return { items: await this.sample(limit), source: 'sample' };
  }
}
