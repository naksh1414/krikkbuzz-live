import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { limit } from '../chat/rateLimit.js';
import { idempotent } from '../common/idempotency.js';
import type { Container } from '../container.js';
import { HttpError, notFound } from '../errors.js';
import { ballsSince } from './ballStore.js';
import { matchEnded, matchExists } from './repository.js';
import { parseSince } from './since.js';
import { scorecard } from './scorecard.js';
import { matchDetail, matchScorecard } from './service.js';

const simBody = z.object({ balls: z.number().int().min(1).max(120).default(6) });

export function matchRoutes(c: Pick<Container, 'simulator' | 'simulateLimiter'>): Router {
  const router = Router();

  router.get('/', async (_q, r) => {
    const { rows } = await pool.query(
      `SELECT id, title, status, result, started_at AS "startedAt",
              team_a AS "teamA", team_b AS "teamB", team_a_code AS "teamACode", team_b_code AS "teamBCode" FROM matches
       ORDER BY (status='live') DESC, (id='demo') DESC, started_at DESC NULLS LAST, id`);
    // shortcut: score = latest innings of latest cycle, computed per request; cache if match list grows
    const matches = await Promise.all(rows.map(async (m) => {
      const all = await ballsSince(m.id, 0);
      const cycle = all.length ? all[all.length - 1]!.cycle : 0;
      const per = [1, 2].map((n) => ({ innings: n, ...scorecard(all.filter((b) => b.cycle === cycle && b.innings === n)) }));
      const played = per.filter((i) => i.legalBalls > 0);
      const { innings, ...score } = played[played.length - 1] ?? per[0]!;
      const { teamA, teamB, teamACode, teamBCode, ...rest } = m;
      const teams = { a: { name: teamA, code: teamACode }, b: { name: teamB, code: teamBCode } };
      return { ...rest, teams, score, innings: played.map((i) => ({ innings: i.innings, runs: i.runs, wickets: i.wickets, overs: i.overs })) };
    }));
    r.json({ matches });
  });

  router.get('/:id', async (q, r) => { r.json(await matchDetail(String(q.params.id))); });
  router.get('/:id/scorecard', async (q, r) => { r.json(await matchScorecard(String(q.params.id))); });

  router.get('/:id/over-summaries', async (q, r) => {
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    const { rows } = await pool.query(
      `SELECT match_id AS "matchId", cycle, innings, over, text, runs, wickets, source,
              json_build_object('runs', score_runs, 'wickets', score_wickets, 'overs', score_overs) AS score
       FROM over_summaries WHERE match_id=$1 AND cycle=(SELECT MAX(cycle) FROM over_summaries WHERE match_id=$1)
       ORDER BY innings, over`, [id]);
    r.json({ summaries: rows });
  });

  router.get('/:id/balls', async (q, r) => {
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    r.json({ balls: await ballsSince(id, parseSince(q.query.since)) });
  });

  router.post('/:id/simulate', requireAuth, requireRole('admin'), idempotent, limit(c.simulateLimiter, (q) => `sim:${q.user!.id}`), async (q, r) => {
    const id = String(q.params.id);
    const { balls } = simBody.parse(q.body ?? {});
    if (!(await matchExists(id))) throw notFound();
    if (await matchEnded(id)) throw new HttpError(423, { error: 'match has ended' });
    r.json(await c.simulator(id).run(balls));
  });

  return router;
}
