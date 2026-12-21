import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { matchExists } from '../matches/repository.js';
import { notFound } from '../errors.js';
import { BUCKETS } from './scoring.js';
import { getLeaderboard, predict } from './service.js';

const body = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().min(0).max(19),
  bucket: z.enum(BUCKETS),
});

export const predictionRoutes = Router();

predictionRoutes.post('/:id/predictions', requireAuth, async (q, r) => {
  const b = body.parse(q.body);
  r.status(201).json({ prediction: await predict(q.user!.id, String(q.params.id), b.innings, b.over, b.bucket) });
});

predictionRoutes.get('/:id/leaderboard', async (q, r) => {
  const id = String(q.params.id);
  if (!(await matchExists(id))) throw notFound();
  r.json({ leaderboard: await getLeaderboard(id) });
});
