import express, { type Express } from 'express';
import { trackHttpErrors } from './admin/httpLog.js';
import { adminRoutes } from './admin/routes.js';
import { aiRoutes } from './ai/routes.js';
import { FallbackProvider } from './ai/fallback.js';
import { requireAuth, requireRole } from './auth/middleware.js';
import { authRoutes } from './auth/routes.js';
import { buildContainer, type Container, type Deps } from './container.js';
import { errorHandler, HttpError } from './errors.js';
import { chatRoutes } from './chat/routes.js';
import { limit } from './chat/rateLimit.js';
import { predictionRoutes } from './predictions/routes.js';
import { newsRoutes } from './news/routes.js';
import { trustProxyHops } from './common/trustProxy.js';
import { matchRoutes } from './matches/routes.js';

export function buildApp(deps: Deps & { container?: Container } = {}): Express {
  const c = deps.container ?? buildContainer(deps);
  const app = express();
  app.set('trust proxy', trustProxyHops()); // default 1 reverse proxy: req.ip is the real client
  app.disable('x-powered-by');
  app.use((q, r, next) => {
    r.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    if (q.path.startsWith('/api/auth')) r.set('Cache-Control', 'no-store');
    if (/%00/i.test(q.url)) return void r.status(404).json({ error: 'not found' }); // NUL cannot reach pg
    next();
  });
  app.use(trackHttpErrors);
  app.use(express.json({ limit: '10kb' }));
  app.get('/api/health', (_q, r) => { r.json({ status: 'ok' }); });
  app.get('/api/health/llm', requireAuth, requireRole('admin'), (_q, r) => { r.json(c.llm instanceof FallbackProvider ? c.llm.status() : { budget: 'none' }); });
  app.use('/api', limit(c.apiIpLimiter, (q) => `api:${q.ip}`, 'too many requests')); // backstop; health routes above are exempt
  app.use('/api/auth', authRoutes(c.authLimiter, c.authIpLimiter));
  app.use('/api/matches', matchRoutes(c));
  app.use('/api/matches', predictionRoutes(c.predictLimiter));
  app.use('/api/matches', chatRoutes(c.chat));
  app.use('/api/matches', aiRoutes(c.llm, c.askLimiter, c.askIpLimiter));
  app.use('/api/news', newsRoutes(c.news));
  app.use('/api/admin', adminRoutes(c.admin));
  app.use('/api', () => { throw new HttpError(404, { error: 'not found' }); });
  app.use(errorHandler);
  return app;
}
