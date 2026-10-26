-- Phase 2b: one-time device proof challenges (Cloud Monitor D1 local only).
CREATE TABLE IF NOT EXISTS device_proof_challenges (
  id TEXT PRIMARY KEY,
  provision_device_id TEXT NOT NULL,
  key_fingerprint TEXT NOT NULL,
  nonce_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_device_proof_expiry ON device_proof_challenges(expires_at);
