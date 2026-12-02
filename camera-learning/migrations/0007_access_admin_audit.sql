-- Independent Cloudflare Access identity for existing entitlement audit records.
-- Old audit rows remain intact; target-account deletion cascades through the existing audit.
CREATE TABLE IF NOT EXISTS product_entitlement_access_actors (
 audit_id TEXT PRIMARY KEY REFERENCES product_entitlement_audit(id) ON DELETE CASCADE,
 actor_email TEXT NOT NULL CHECK(length(actor_email) BETWEEN 3 AND 254),
 actor_subject TEXT NOT NULL CHECK(length(actor_subject) BETWEEN 1 AND 128)
);
