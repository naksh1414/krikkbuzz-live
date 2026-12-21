import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import type { Limiter } from '../chat/rateLimit.js';
import { HttpError, notFound } from '../errors.js';
import { text } from '../http.js';
import { matchExists } from '../matches/repository.js';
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

  return router;
}
