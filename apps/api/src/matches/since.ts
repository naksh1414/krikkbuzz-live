import { HttpError } from '../errors.js';

const INT4_MAX = 2147483647;

// seq is an int4; anything above the max seq just returns nothing, so clamp instead of letting pg overflow
export function parseSince(raw: unknown): number {
  if (raw === undefined || raw === '') return 0;
  if (typeof raw !== 'string' || !/^\d{1,20}$/.test(raw)) throw new HttpError(400, { error: 'invalid since' });
  return Math.min(Number(raw), INT4_MAX);
}
