import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth/middleware.js';
import { notFound } from '../errors.js';
import { text } from '../http.js';
import { matchExists } from '../matches/repository.js';
import type { ChatService } from './service.js';

const body = z.object({ text: text(1, 300) });

export function chatRoutes(chat: ChatService): Router {
  const router = Router();

  router.post('/:id/chat', requireAuth, async (q, r) => {
    const { text } = body.parse(q.body);
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    r.status(201).json({ message: await chat.post(q.user!, id, text) });
  });

  router.get('/:id/chat', async (q, r) => {
    const id = String(q.params.id);
    if (!(await matchExists(id))) throw notFound();
    const n = Number(q.query.limit ?? 50);
    r.json({ messages: await chat.recent(id, Number.isInteger(n) ? Math.min(Math.max(n, 1), 100) : 50) });
  });

  return router;
}
