import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { limit, type Limiter } from '../chat/rateLimit.js';
import { idempotent } from '../common/idempotency.js';
import { matchExists } from '../matches/repository.js';
import { notFound } from '../errors.js';
import { BUCKETS } from './scoring.js';
import { getLeaderboard, predict } from './service.js';

const body = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(0).max(19),
  bucket: z.enum(BUCKETS),
});

export function predictionRoutes(limiter: Limiter): Router {
  const router = Router();

  router.post('/:id/predictions', requireAuth, idempotent, limit(limiter, (q) => `predict:${q.user!.id}`), async (q, r) => {
    const b = body.parse(q.body);
    r.status(201).json({ prediction: await predict(q.user!.id, String(q.params.id), b.innings, b.over, b.bucket) });
  });

  router.get('/:id/leaderboard', async (q, r) => {
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    r.json({ leaderboard: await getLeaderboard(id) });
  });

  return router;
}
