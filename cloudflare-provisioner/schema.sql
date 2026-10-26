CREATE TABLE IF NOT EXISTS activation_codes (
  code_hash TEXT PRIMARY KEY,
  device_id TEXT UNIQUE,
  device_key_hash TEXT,
  tunnel_id TEXT,
  hostname TEXT,
  created_at TEXT NOT NULL,
  claimed_at TEXT,
  phase TEXT NOT NULL DEFAULT 'new',
  lease_until INTEGER NOT NULL DEFAULT 0
);

-- Public one-click registration: each device ID has one pinned public key and Tunnel.
-- Preserve activation_codes for already-issued legacy activations; no destructive migration.
CREATE TABLE IF NOT EXISTS device_registrations (
  device_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  ip_bucket TEXT NOT NULL,
  registered_day TEXT NOT NULL,
  gateway_port INTEGER NOT NULL,
  tunnel_id TEXT UNIQUE,
  hostname TEXT UNIQUE,
  created_at TEXT NOT NULL,
  phase TEXT NOT NULL DEFAULT 'new',
  lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_device_register_limit ON device_registrations(ip_bucket,registered_day);

-- A signed proof is accepted once, scoped to key+device+IP and expires in 180 sec.
CREATE TABLE IF NOT EXISTS registration_challenges (
  challenge_id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  nonce_hash TEXT NOT NULL,
  ip_bucket TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_challenge_ip_hour ON registration_challenges(ip_bucket,created_at);

