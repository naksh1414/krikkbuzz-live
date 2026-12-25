import type { RequestHandler } from 'express';

export type HttpEvent = { at: string; method: string; route: string; status: number };

const MAX = 200;
export const httpEvents: HttpEvent[] = [];

// remembers only 429 and 5xx responses, newest last; path without the query string
export const trackHttpErrors: RequestHandler = (q, r, next) => {
  r.on('finish', () => {
    if (r.statusCode !== 429 && r.statusCode < 500) return;
    const route = q.originalUrl.split('?')[0]!.slice(0, 120);
    httpEvents.push({ at: new Date().toISOString(), method: q.method, route, status: r.statusCode });
    if (httpEvents.length > MAX) httpEvents.shift();
  });
  next();
};
