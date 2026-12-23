import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { pool } from './pool.js';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

const DESK = 'Krikbuzz Desk';
const SAMPLE_NEWS: [string, string, number][] = [
  ['Openers set up a commanding start in the powerplay', 'A brisk opening stand put the chasing side ahead of the required rate before the first change of bowling.', 2],
  ['Spinners tighten the screws in the middle overs', 'Three quiet overs in a row from the slow bowlers dried up the boundaries and forced a mistimed shot.', 5],
  ['Late-order cameo lifts total past 180', 'A quick-fire finish added 42 off the last four overs to turn a par score into a challenging one.', 9],
  ['Pace attack strikes early with the new ball', 'Two wickets inside the first three overs left the batting side rebuilding from the outset.', 14],
  ['Captain praises fielding unit after sharp catching display', 'Three clean catches and a direct-hit run-out changed the momentum of the contest.', 21],
  ['Pitch report: slow surface expected to assist turn', 'Groundstaff left some grass on, but the surface is likely to grip and slow down as the day goes on.', 27],
  ['Squad update: all-rounder declared fit for the next fixture', 'The medical team cleared the all-rounder after a minor niggle, adding balance to the playing eleven.', 36],
  ['Young batter earns player-of-the-match honours', 'A composed half-century under pressure anchored the innings and set up a comfortable finish.', 46],
];

export async function migrate(): Promise<void> {
  await pool.query(schema);
  await pool.query(
    "INSERT INTO matches (id, title, status) VALUES ('demo', 'Demo T20', 'live') ON CONFLICT DO NOTHING",
  );
  if (!(await pool.query('SELECT 1 FROM news_items LIMIT 1')).rowCount) {
    for (const [title, summary, hoursAgo] of SAMPLE_NEWS) {
      await pool.query(
        "INSERT INTO news_items (title, summary, url, source, published_at) VALUES ($1, $2, '#', $3, now() - make_interval(hours => $4))",
        [title, summary, DESK, hoursAgo],
      );
    }
  }
  const hash = await bcrypt.hash(config.adminPassword, 10);
  await pool.query(
    "INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin') ON CONFLICT (email) DO NOTHING",
    [config.adminEmail.toLowerCase(), hash],
  );
}
