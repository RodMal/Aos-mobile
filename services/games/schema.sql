-- The game store's tables (RG3, docs/NPC-LEARNING.md). Safe to run again.

CREATE TABLE IF NOT EXISTS games (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  received_at    timestamptz NOT NULL DEFAULT now(),
  -- SHA-256 of what was played, so a game is kept once.
  hash           text NOT NULL UNIQUE,
  device_id      uuid NOT NULL,
  schema_version text NOT NULL,
  rules_version  integer NOT NULL,
  npc_version    integer NOT NULL,
  record         jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS games_device_id ON games (device_id);

-- Uploads per day by device, by internet address (a keyed hash, never the address) and for the
-- whole service. Rows older than a day are dropped as new uploads come in.
CREATE TABLE IF NOT EXISTS upload_counts (
  day  date NOT NULL,
  who  text NOT NULL,
  n    integer NOT NULL,
  PRIMARY KEY (day, who)
);
