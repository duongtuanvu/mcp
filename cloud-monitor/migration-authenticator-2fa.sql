-- TOTP authenticator enrollment and password-first login challenge.
-- Apply only to LinSuMi Cloud Monitor D1 after existing migrations.
CREATE TABLE IF NOT EXISTS account_totp (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pending_cipher TEXT,
  pending_expires_at INTEGER,
  secret_cipher TEXT,
  enabled_at INTEGER,
  last_step INTEGER NOT NULL DEFAULT -1
);
CREATE TABLE IF NOT EXISTS totp_login_challenges (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_totp_login_expiry ON totp_login_challenges(expires_at);
CREATE TABLE IF NOT EXISTS totp_backup_codes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at INTEGER,
  PRIMARY KEY(user_id,code_hash)
);
