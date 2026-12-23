import { Router } from 'express';
import type { NewsService } from './service.js';

export function newsRoutes(news: Pick<NewsService, 'get'>): Router {
  const router = Router();
  router.get('/', async (q, r) => {
    const n = Number.parseInt(String(q.query.limit), 10);
    r.json(await news.get(Number.isFinite(n) ? Math.min(20, Math.max(1, n)) : 8));
  });
  return router;
}
