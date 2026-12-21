import type { RequestHandler } from 'express';
import { pool } from '../db/pool.js';
import { verifyToken } from './jwt.js';

export type AuthUser = { id: number; email: string; name: string; role: 'fan' | 'admin' };

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  try {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    if (!m) return void res.status(401).json({ error: 'unauthorized' });
    const { sub } = verifyToken(m[1]!);
    // role re-read from DB so demotion takes effect immediately
    const r = await pool.query('SELECT id, email, name, role FROM users WHERE id=$1', [sub]);
    if (!r.rows[0]) return void res.status(401).json({ error: 'unauthorized' });
    req.user = r.rows[0];
    next();
  } catch {
    res.status(401).json({ error: 'unauthorized' });
  }
};

export const requireRole =
  (role: AuthUser['role']): RequestHandler =>
  (req, res, next) =>
    req.user?.role === role ? next() : void res.status(403).json({ error: 'forbidden' });
