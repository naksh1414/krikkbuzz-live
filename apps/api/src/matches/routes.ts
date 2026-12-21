import { Router } from 'express';
import { pool } from '../db/pool.js';
import { ballsSince } from './ballStore.js';
import { scorecard } from './scorecard.js';

export const matchRoutes = Router();

matchRoutes.get('/', async (_q, r) => {
  const { rows } = await pool.query('SELECT id, title, status FROM matches ORDER BY id');
  // shortcut: score = latest innings of latest cycle, computed per request; cache if match list grows
  const matches = await Promise.all(rows.map(async (m) => {
    const all = await ballsSince(m.id, 0);
    const last = all[all.length - 1];
    return { ...m, score: scorecard(last ? all.filter((b) => b.cycle === last.cycle && b.innings === last.innings) : []) };
  }));
  r.json({ matches });
});

matchRoutes.get('/:id/balls', async (q, r) => {
  const id = String(q.params.id);
  if (!(await pool.query('SELECT 1 FROM matches WHERE id=$1', [id])).rowCount) { r.status(404).json({ error: 'not found' }); return; }
  const since = Number(q.query.since ?? 0);
  r.json({ balls: await ballsSince(id, Number.isInteger(since) && since > 0 ? since : 0) });
});
