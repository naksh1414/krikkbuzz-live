import express, { type Express } from 'express';
import { aiRoutes } from './ai/routes.js';
import { authRoutes } from './auth/routes.js';
import { buildContainer, type Container, type Deps } from './container.js';
import { errorHandler } from './errors.js';
import { chatRoutes } from './chat/routes.js';
import { predictionRoutes } from './predictions/routes.js';
import { matchRoutes } from './matches/routes.js';

export function buildApp(deps: Deps & { container?: Container } = {}): Express {
  const c = deps.container ?? buildContainer(deps);
  const app = express();
  app.set('trust proxy', 1); // behind one reverse proxy: req.ip is the real client
  app.use(express.json({ limit: '10kb' }));
  app.get('/api/health', (_q, r) => { r.json({ status: 'ok' }); });
  app.use('/api/auth', authRoutes(c.authLimiter));
  app.use('/api/matches', matchRoutes(c));
  app.use('/api/matches', predictionRoutes);
  app.use('/api/matches', chatRoutes(c.chat));
  app.use('/api/matches', aiRoutes(c.llm, c.askLimiter));
  app.use(errorHandler);
  return app;
}
