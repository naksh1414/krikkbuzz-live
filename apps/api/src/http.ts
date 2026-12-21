import { z } from 'zod';

// Postgres rejects NUL in text; refuse it at the boundary instead of 500ing
export const noNul = (s: string): boolean => !s.includes('\u0000');
export const text = (min: number, max: number) => z.string().trim().min(min).max(max).refine(noNul);
