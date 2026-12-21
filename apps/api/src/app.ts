import express, { type ErrorRequestHandler, type Express } from 'express';
import type { LLMProvider } from './ai/provider.js';
import { authRoutes } from './auth/routes.js';
import { matchRoutes } from './matches/routes.js';

export function buildApp(_deps: { llm?: LLMProvider } = {}): Express {
  const app = express();
  app.use(express.json({ limit: '10kb' }));
  app.get('/api/health', (_q, r) => { r.json({ status: 'ok' }); });
  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);
  const onError: ErrorRequestHandler = (e, _q, r, _n) => {
    // malformed JSON body etc: 4xx from body parser, else generic 500 (no leak)
    const s = typeof e?.status === 'number' && e.status < 500 ? e.status : 500;
    if (s === 500) console.error(e);
    r.status(s).json({ error: s === 500 ? 'internal error' : 'bad request' });
  };
  app.use(onError);
  return app;
}
