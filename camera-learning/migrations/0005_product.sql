-- Additive Phase 6 migration. No automatic billing or default administrators.
CREATE TABLE IF NOT EXISTS product_entitlements (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL CHECK(expires_at > 0),
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_entitlement_expiry ON product_entitlements(expires_at);
CREATE TABLE IF NOT EXISTS product_entitlement_audit (
 id TEXT PRIMARY KEY,
 actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 action TEXT NOT NULL CHECK(action IN ('grant','revoke')),
 expires_at INTEGER,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_audit_target ON product_entitlement_audit(target_id,created_at DESC);
