import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../auth/middleware.js';
import type { AdminService } from './service.js';

const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) });

export function adminRoutes(admin: AdminService): Router {
  const router = Router();
  router.use(requireAuth, requireRole('admin'), (_q, r, next) => { r.set('Cache-Control', 'no-store'); next(); });
  router.get('/overview', async (_q, r) => { r.json(await admin.overview()); });
  router.get('/ai', async (_q, r) => { r.json(await admin.ai()); });
  router.get('/dashboard', async (q, r) => { r.json(await admin.dashboard(activityQuery.parse(q.query).limit)); });
  router.get('/activity', async (q, r) => { r.json(await admin.activity(activityQuery.parse(q.query).limit)); });
  return router;
}
