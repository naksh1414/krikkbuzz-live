import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pool } from './pool.js';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export async function migrate(): Promise<void> {
  await pool.query(schema);
  await pool.query(
    "INSERT INTO matches (id, title, status) VALUES ('demo', 'Demo T20', 'live') ON CONFLICT DO NOTHING",
  );
  const hash = await bcrypt.hash(config.adminPassword, 10);
  await pool.query(
    "INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin') ON CONFLICT (email) DO NOTHING",
    [config.adminEmail.toLowerCase(), hash],
  );
}
