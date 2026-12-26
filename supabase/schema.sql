-- Supabase PostgreSQL schema for Quiet Corner Loft (Habbo Online)
-- Run this in your Supabase SQL Editor when connecting your Supabase project.

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_lower TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  motto TEXT NOT NULL DEFAULT '',
  habbo_username TEXT NOT NULL DEFAULT '',
  habbo_figure TEXT NOT NULL DEFAULT '',
  avatar_colors JSONB NOT NULL DEFAULT '{"hair":"#413d4c","scarf":"#cccccc","shirt":"#3b3b3b","pants":"#4d4d4d","shoes":"#999999"}'::jsonb,
  credits INTEGER NOT NULL DEFAULT 5000,
  respects_received INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_username_lower ON accounts (username_lower);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  owner_username TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Chat',
  floor_tiles JSONB NOT NULL,
  props_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  wall_color TEXT NOT NULL DEFAULT '#b2b4bc',
  floor_color TEXT NOT NULL DEFAULT '#99986c',
  access_mode TEXT NOT NULL DEFAULT 'open',
  max_users INTEGER NOT NULL DEFAULT 25,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rooms_owner_id ON rooms (owner_id);

CREATE TABLE IF NOT EXISTS room_furni (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  classname TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  col INTEGER NOT NULL,
  row INTEGER NOT NULL,
  z DOUBLE PRECISION NOT NULL DEFAULT 0,
  dir INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL DEFAULT 0,
  xdim INTEGER NOT NULL DEFAULT 1,
  ydim INTEGER NOT NULL DEFAULT 1,
  can_sit BOOLEAN NOT NULL DEFAULT FALSE,
  can_lay BOOLEAN NOT NULL DEFAULT FALSE,
  can_stand BOOLEAN NOT NULL DEFAULT FALSE,
  height DOUBLE PRECISION NOT NULL DEFAULT 1,
  placed_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_room_furni_room_id ON room_furni (room_id);

CREATE TABLE IF NOT EXISTS user_inventory (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  classname TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  xdim INTEGER NOT NULL DEFAULT 1,
  ydim INTEGER NOT NULL DEFAULT 1,
  can_sit BOOLEAN NOT NULL DEFAULT FALSE,
  can_lay BOOLEAN NOT NULL DEFAULT FALSE,
  can_stand BOOLEAN NOT NULL DEFAULT FALSE,
  height DOUBLE PRECISION NOT NULL DEFAULT 1,
  quantity INTEGER NOT NULL DEFAULT 1,
  UNIQUE (account_id, classname)
);

CREATE INDEX IF NOT EXISTS idx_user_inventory_account ON user_inventory (account_id);

CREATE TABLE IF NOT EXISTS room_rights (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  granted_at BIGINT NOT NULL,
  PRIMARY KEY (room_id, account_id)
);

CREATE TABLE IF NOT EXISTS friendships (
  id TEXT PRIMARY KEY,
  user_a TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_b TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_friendships_users ON friendships (user_a, user_b);

CREATE TABLE IF NOT EXISTS respect_logs (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  date_str TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

-- Enable Row Level Security (server uses SUPABASE_SECRET_KEY [sb_secret_...] or legacy SUPABASE_SERVICE_ROLE_KEY)
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_furni ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_rights ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE respect_logs ENABLE ROW LEVEL SECURITY;

-- Allow authenticated/public reads for non-sensitive room navigator listing if accessed via client
CREATE POLICY "Public rooms readable" ON rooms
  FOR SELECT USING (true);
CREATE POLICY "Public room furni readable" ON room_furni
  FOR SELECT USING (true);
CREATE POLICY "Public room rights readable" ON room_rights
  FOR SELECT USING (true);
