import { pool } from '../db/pool.js';

export type NewsItem = { id: string; title: string; summary: string; url: string; source: string; publishedAt: string };

export async function sampleNews(limit: number): Promise<NewsItem[]> {
  const { rows } = await pool.query(
    'SELECT id::text, title, summary, url, source, published_at FROM news_items ORDER BY published_at DESC LIMIT $1',
    [limit],
  );
  return rows.map((r) => ({ id: `sample-${r.id}`, title: r.title, summary: r.summary, url: r.url, source: r.source, publishedAt: r.published_at.toISOString() }));
}
