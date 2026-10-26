-- LinSuMi Cloud Monitor Phase 2 (isolated Monitor D1 only).
-- NEVER apply to mcp-device-provisioning production D1.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS monitor_devices (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  provision_device_id TEXT,
  public_key_jwk TEXT,
  key_fingerprint TEXT,
  credential_generation INTEGER NOT NULL DEFAULT 1 CHECK(credential_generation>=1),
  online_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  disabled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_monitor_devices_owner ON monitor_devices(owner_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_monitor_devices_active_provision_id
  ON monitor_devices(provision_device_id) WHERE provision_device_id IS NOT NULL AND disabled_at IS NULL;

-- Client generates proof of device possession and a short-lived pairing code.
-- Store hash ONLY. Owner must be authenticated before approving claim.
CREATE TABLE IF NOT EXISTS device_claims (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  provision_device_id TEXT NOT NULL,
  public_key_jwk TEXT NOT NULL,
  key_fingerprint TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  consumed_at INTEGER,
  approved_by_user_id TEXT REFERENCES users(id),
  device_id TEXT REFERENCES monitor_devices(id),
  purpose TEXT NOT NULL CHECK(purpose IN ('attach','recover')),
  requested_recovery_id TEXT REFERENCES monitor_devices(id)
);
CREATE INDEX IF NOT EXISTS idx_device_claims_expiry ON device_claims(expires_at);

-- Recovery preserves logical device row + historical activity, rotates its
-- provision identity/key generation and invalidates the prior credential.
CREATE TABLE IF NOT EXISTS device_recovery_audit (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES monitor_devices(id),
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  old_provision_device_id TEXT,
  new_provision_device_id TEXT NOT NULL,
  old_key_fingerprint TEXT,
  new_key_fingerprint TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  claim_id TEXT NOT NULL UNIQUE REFERENCES device_claims(id)
);
CREATE INDEX IF NOT EXISTS idx_device_recovery_device ON device_recovery_audit(device_id,occurred_at);

-- All future Monitor API reads/writes MUST scope by owner_user_id in SQL and
-- re-verify session on every operation. UI-only filtering is NOT authorization.
