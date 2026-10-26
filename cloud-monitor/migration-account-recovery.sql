-- Cloud Monitor Account Recovery. Apply ONLY to isolated Monitor D1.
-- Strong random 192-bit code is shown once; only SHA-256(domain|code) is stored.
CREATE TABLE IF NOT EXISTS account_recovery (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  rotated_at INTEGER NOT NULL,
  rotation_nonce TEXT NOT NULL
);
