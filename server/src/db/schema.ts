/**
 * Portable schema (runs on SQLite and Postgres). The CHECK constraints on
 * offers are a database-level backstop for the inventory invariant: even if
 * application logic were wrong, a write that oversells fails instead of
 * committing.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id           TEXT PRIMARY KEY,
  username     TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credentials (
  player_id     TEXT PRIMARY KEY REFERENCES players (id),
  password_hash TEXT NOT NULL
);

-- Stores a SHA-256 of the bearer token, never the token itself.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  player_id  TEXT NOT NULL REFERENCES players (id),
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS offers (
  id          TEXT PRIMARY KEY,
  game        TEXT NOT NULL,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL CHECK (category IN ('currency_pack', 'skin', 'bundle')),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  opens_at    BIGINT NOT NULL,
  stock       INTEGER NOT NULL CHECK (stock >= 0),
  reserved    INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  sold        INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
  CHECK (sold + reserved <= stock)
);

CREATE TABLE IF NOT EXISTS reservations (
  id         TEXT PRIMARY KEY,
  offer_id   TEXT NOT NULL REFERENCES offers (id),
  player_id  TEXT NOT NULL REFERENCES players (id),
  quantity   INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 3),
  status     TEXT NOT NULL CHECK (status IN ('active', 'paid', 'expired', 'failed')),
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS reservations_status_expires ON reservations (status, expires_at);
CREATE INDEX IF NOT EXISTS reservations_player ON reservations (player_id);

CREATE TABLE IF NOT EXISTS orders (
  id             TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL UNIQUE REFERENCES reservations (id),
  player_id      TEXT NOT NULL REFERENCES players (id),
  offer_id       TEXT NOT NULL REFERENCES offers (id),
  quantity       INTEGER NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('confirmed', 'refund_required')),
  created_at     BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_player ON orders (player_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id       TEXT PRIMARY KEY,
  reservation_id TEXT NOT NULL,
  status         TEXT NOT NULL,
  received_at    BIGINT NOT NULL
);
`;
