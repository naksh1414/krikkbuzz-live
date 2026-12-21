import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import type { Limiter } from '../chat/rateLimit.js';
import { noNul, text } from '../http.js';
import { signToken } from './jwt.js';

const signup = z.object({
  email: z.email().max(254).refine(noNul),
  name: text(1, 50),
  password: z.string().min(8).max(72).refine(noNul), // bcrypt truncates at 72 bytes
});
const login = z.object({ email: z.string().max(254).refine(noNul), password: z.string().max(72).refine(noNul) });

// compared against when email unknown, so timing does not reveal existence
const dummyHash = bcrypt.hashSync('dummy-password', 10);

export function authRoutes(limiter: Limiter, ipLimiter: Limiter): Router {
  const authRoutes = Router();
  // 10 attempts/min per target email slows password guessing; loose per-ip backstop catches spray
  authRoutes.use((q, r, next) => {
    const email = String(q.body?.email ?? '').toLowerCase();
    return limiter.allow(`auth:${email}`) && ipLimiter.allow(`authip:${q.ip}`) ? next() : void r.status(429).json({ error: 'too many attempts' });
  });

  authRoutes.post('/signup', async (req, res) => {
    const p = signup.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: 'invalid input' });
    const hash = await bcrypt.hash(p.data.password, 10);
    try {
      const r = await pool.query(
        "INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) RETURNING id, email, name, role",
        [p.data.email.toLowerCase(), p.data.name, hash],
      );
      const user = r.rows[0];
      res.status(201).json({ token: signToken(user.id), user });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') return void res.status(409).json({ error: 'email taken' });
      throw e;
    }
  });

  authRoutes.post('/login', async (req, res) => {
    const p = login.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: 'invalid input' });
    const r = await pool.query('SELECT id, email, name, role, password_hash FROM users WHERE email=$1', [
      p.data.email.toLowerCase(),
    ]);
    const row = r.rows[0];
    const ok = await bcrypt.compare(p.data.password, row?.password_hash ?? dummyHash);
    if (!row || !ok) return void res.status(401).json({ error: 'invalid credentials' });
    const { password_hash: _h, ...user } = row;
    res.json({ token: signToken(user.id), user });
  });
  return authRoutes;
}
