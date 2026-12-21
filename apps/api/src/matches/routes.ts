import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import type { Container } from '../container.js';
import { notFound } from '../errors.js';
import { ballsSince } from './ballStore.js';
import { matchExists } from './repository.js';
import { scorecard } from './scorecard.js';

const simBody = z.object({ balls: z.number().int().min(1).max(120).default(6) });

export function matchRoutes(c: Pick<Container, 'simulator'>): Router {
  const router = Router();

  router.get('/', async (_q, r) => {
    const { rows } = await pool.query('SELECT id, title, status FROM matches ORDER BY id');
    // shortcut: score = latest innings of latest cycle, computed per request; cache if match list grows
    const matches = await Promise.all(rows.map(async (m) => {
      const all = await ballsSince(m.id, 0);
      const last = all[all.length - 1];
      return { ...m, score: scorecard(last ? all.filter((b) => b.cycle === last.cycle && b.innings === last.innings) : []) };
    }));
    r.json({ matches });
  });

  router.get('/:id/balls', async (q, r) => {
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    const since = Number(q.query.since ?? 0);
    r.json({ balls: await ballsSince(id, Number.isInteger(since) && since > 0 ? since : 0) });
  });

  router.post('/:id/simulate', requireAuth, requireRole('admin'), async (q, r) => {
    const id = String(q.params.id);
    const { balls } = simBody.parse(q.body ?? {});
    if (!(await matchExists(id))) throw notFound();
    r.json(await c.simulator(id).run(balls));
  });

  return router;
}
