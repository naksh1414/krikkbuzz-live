import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(readonly status: number, readonly body: { error: string; retryAfterSec?: number }) { super(body.error); }
}
export const notFound = () => new HttpError(404, { error: 'not found' });
export const badRequest = () => new HttpError(400, { error: 'invalid input' });

// single place that maps typed errors to status codes
export const errorHandler: ErrorRequestHandler = (e, _q, r, _n) => {
  if (e instanceof HttpError) {
    if (e.body.retryAfterSec) r.set('Retry-After', String(e.body.retryAfterSec));
    return void r.status(e.status).json(e.body);
  }
  if (e instanceof ZodError) return void r.status(400).json({ error: 'invalid input' });
  if (typeof e?.code === 'string' && e.code.startsWith('22')) return void r.status(400).json({ error: 'invalid input' }); // pg data exception
  const s = typeof e?.status === 'number' && e.status < 500 ? e.status : 500; // body-parser errors
  if (s === 500) console.error(e);
  r.status(s).json({ error: s === 500 ? 'internal error' : 'bad request' });
};
