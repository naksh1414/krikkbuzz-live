import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import type { Limiter } from '../chat/rateLimit.js';
import { HttpError, notFound } from '../errors.js';
import { text } from '../http.js';
import { matchExists } from '../matches/repository.js';
import { pool } from '../db/pool.js';
import { answerQuestion, buildStats } from './ask.js';
import type { LLMProvider } from './provider.js';

const body = z.object({ question: text(1, 300) });

export function aiRoutes(llm: LLMProvider, askLimiter: Limiter): Router {
  const router = Router();

  router.post('/:id/ask', requireAuth, async (q, r) => {
    const { question } = body.parse(q.body);
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    if (!askLimiter.allow(`ask:${q.user!.id}`)) throw new HttpError(429, { error: 'slow down' });
    r.json({ answer: await answerQuestion(question, await buildStats(id), llm) });
  });

  router.get('/:id/summaries', async (q, r) => {
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    const { rows } = await pool.query(
      `SELECT cycle, innings, text, highlights FROM (
         SELECT * FROM summaries WHERE match_id=$1 ORDER BY cycle DESC, innings DESC LIMIT 20) t
       ORDER BY cycle, innings`, [id]);
    r.json({ summaries: rows });
  });

  return router;
}
