import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { limit, type Limiter } from '../chat/rateLimit.js';
import { notFound } from '../errors.js';
import { text } from '../http.js';
import { matchExists } from '../matches/repository.js';
import { pool } from '../db/pool.js';
import { latestState } from '../matches/ballStore.js';
import { answerQuestion, BUSY, buildStats } from './ask.js';
import type { LLMProvider } from './provider.js';

const body = z.object({ question: text(1, 300) });

export function aiRoutes(llm: LLMProvider, askLimiter: Limiter, askIpLimiter: Limiter): Router {
  const router = Router();
  // single-flight: bursts of the same question cost one call; the promise is cached so concurrent askers share it,
  // and a rejection reaches every waiter and is dropped from the cache
  const cache = new Map<string, { a: Promise<string>; exp: number }>();

  router.post('/:id/ask', requireAuth, limit(askLimiter, (q) => `ask:${q.user!.id}`), limit(askIpLimiter, (q) => `askip:${q.ip}`), async (q, r) => {
    const { question } = body.parse(q.body);
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    const seq = (await latestState(id))?.last.seq ?? 0;
    const key = `${id}|${question.toLowerCase().replace(/\s+/g, ' ').trim()}|${Math.floor(seq / 3)}`;
    let hit = cache.get(key);
    if (!hit || hit.exp < Date.now()) {
      for (const [k, v] of cache) if (v.exp < Date.now()) cache.delete(k);
      cache.set(key, (hit = { a: buildStats(id).then((st) => answerQuestion(question, st, llm)), exp: Date.now() + 15_000 }));
      hit.a.then((a) => a === BUSY && cache.delete(key), () => cache.delete(key));
    }
    r.json({ answer: await hit.a });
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
