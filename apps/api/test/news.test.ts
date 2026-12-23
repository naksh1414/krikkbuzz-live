import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { NewsService } from '../src/news/service.js';
import { newsRoutes } from '../src/news/routes.js';

const rss = (items: string) => `<?xml version="1.0"?><rss><channel>${items}</channel></rss>`;
const item = (t: string, link: string, d = '<p>Big <b>win</b> today</p>') =>
  `<item><title>${t}</title><description><![CDATA[${d}]]></description><link>${link}</link><pubDate>Tue, 22 Dec 2026 10:00:00 GMT</pubDate></item>`;
const sample = [{ id: 's1', title: 'Sample', summary: 's', url: '#', source: 'Krikbuzz Desk', publishedAt: '2026-12-22T00:00:00.000Z' }];
const make = (fetcher: () => Promise<string>, now = () => 0) => new NewsService(fetcher, async (n) => sample.slice(0, n), 'BBC Sport', now);

describe('news', () => {
  it('parses live items and strips html', async () => {
    const r = await make(async () => rss(item('A &amp; B', 'https://x.test/a'))).get(8);
    expect(r.source).toBe('live');
    expect(r.items[0]).toMatchObject({ title: 'A & B', summary: 'Big win today', url: 'https://x.test/a', source: 'BBC Sport', publishedAt: '2026-12-22T10:00:00.000Z' });
  });
  it('drops non-http urls', async () => {
    const r = await make(async () => rss(item('bad', 'javascript:alert(1)') + item('ok', 'http://x.test/b'))).get(8);
    expect(r.items.map((i) => i.title)).toEqual(['ok']);
  });
  it('truncates summary to 200', async () => {
    const r = await make(async () => rss(item('t', 'https://x.test/a', 'z'.repeat(500)))).get(8);
    expect(r.items[0]?.summary.length).toBe(200);
  });
  it('feed throws -> sample', async () => {
    expect(await make(async () => { throw new Error('down'); }).get(8)).toEqual({ items: sample, source: 'sample' });
  });
  it('garbage xml -> sample', async () => {
    expect((await make(async () => '<<not xml').get(8)).source).toBe('sample');
    expect((await make(async () => rss('')).get(8)).source).toBe('sample');
  });
  it('caches 10 min', async () => {
    const f = vi.fn(async () => rss(item('a', 'https://x.test/a')));
    let t = 0;
    const s = make(f, () => t);
    await s.get(8); t = 599_000; await s.get(8);
    expect(f).toHaveBeenCalledTimes(1);
    t = 601_000; await s.get(8);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('serves stale after failed refresh', async () => {
    let fail = false; let t = 0;
    const s = make(async () => { if (fail) throw new Error('x'); return rss(item('a', 'https://x.test/a')); }, () => t);
    await s.get(8); fail = true; t = 700_000;
    const r = await s.get(8);
    expect(r.source).toBe('live'); expect(r.items).toHaveLength(1);
  });
  it('limit clamped', async () => {
    const many = Array.from({ length: 30 }, (_, i) => item('t' + i, 'https://x.test/' + i)).join('');
    const app = express().use('/api/news', newsRoutes(make(async () => rss(many))));
    expect((await request(app).get('/api/news')).body.items).toHaveLength(8);
    expect((await request(app).get('/api/news?limit=99')).body.items).toHaveLength(20);
    expect((await request(app).get('/api/news?limit=0')).body.items).toHaveLength(1);
    expect((await request(app).get('/api/news?limit=abc')).body.items).toHaveLength(8);
  });
});
