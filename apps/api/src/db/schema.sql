CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin'))
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live'
);
CREATE TABLE IF NOT EXISTS balls (
  match_id TEXT NOT NULL REFERENCES matches(id),
  seq INTEGER NOT NULL,
  cycle INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  over INTEGER NOT NULL,
  ball_in_over INTEGER NOT NULL,
  legal BOOLEAN NOT NULL,
  runs_bat INTEGER NOT NULL,
  extras INTEGER NOT NULL DEFAULT 0,
  extra_type TEXT,
  wicket BOOLEAN NOT NULL DEFAULT false,
  batter TEXT NOT NULL,
  bowler TEXT NOT NULL,
  commentary TEXT,
  PRIMARY KEY (match_id, seq)
);
ALTER TABLE balls ADD COLUMN IF NOT EXISTS non_striker TEXT;
CREATE TABLE IF NOT EXISTS predictions (
  user_id INTEGER NOT NULL REFERENCES users(id),
  match_id TEXT NOT NULL REFERENCES matches(id),
  cycle INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  over INTEGER NOT NULL,
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points INTEGER,
  UNIQUE (user_id, match_id, cycle, innings, over)
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS summaries (
  match_id TEXT NOT NULL REFERENCES matches(id),
  cycle INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  text TEXT NOT NULL,
  highlights JSONB NOT NULL,
  PRIMARY KEY (match_id, cycle, innings)
);
CREATE TABLE IF NOT EXISTS news_items (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  url TEXT NOT NULL,
  source TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE matches ADD COLUMN IF NOT EXISTS result TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_a TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_b TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_a_code TEXT;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS team_b_code TEXT;
-- first cycle played with squad names; earlier cycles keep the names already stored on their balls
ALTER TABLE matches ADD COLUMN IF NOT EXISTS squad_from_cycle INTEGER;
CREATE TABLE IF NOT EXISTS squad_players (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  team CHAR(1) NOT NULL CHECK (team IN ('a','b')),
  batting_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('batter','bowler','all-rounder','wicketkeeper')),
  is_captain BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (match_id, team, batting_order)
);
CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS over_summaries (
  match_id TEXT NOT NULL REFERENCES matches(id),
  cycle INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  over INTEGER NOT NULL,
  text TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('ai','template')),
  runs INTEGER NOT NULL,
  wickets INTEGER NOT NULL,
  score_runs INTEGER NOT NULL,
  score_wickets INTEGER NOT NULL,
  score_overs TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, cycle, innings, over)
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code INTEGER,
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);
-- admin dashboard: recent signups and predictions per minute (rows before this column get the migration time)
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS predictions_created_at ON predictions (created_at);
