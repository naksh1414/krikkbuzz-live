import { pool } from '../db/pool.js';

export const matchExists = async (id: string): Promise<boolean> =>
  (await pool.query('SELECT 1 FROM matches WHERE id=$1', [id])).rowCount === 1;
