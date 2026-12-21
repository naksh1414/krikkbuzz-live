import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const signToken = (userId: number): string =>
  jwt.sign({ sub: userId }, config.jwtSecret, { algorithm: 'HS256', expiresIn: '7d' });

export function verifyToken(t: string): { sub: number } {
  const p = jwt.verify(t, config.jwtSecret, { algorithms: ['HS256'] });
  if (typeof p === 'string' || typeof p.sub !== 'number') throw new Error('bad token');
  return { sub: p.sub };
}
