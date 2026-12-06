-- Additive; retain legacy entitlement and audit records.
CREATE TABLE IF NOT EXISTS site_ad_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), config TEXT NOT NULL,
 updated_at INTEGER NOT NULL, updated_by TEXT NOT NULL
);
