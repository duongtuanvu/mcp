-- Cloud Monitor Phase 3: bounded, read-only activity metadata (Monitor D1 ONLY).
-- No prompts, tool arguments, outputs, screenshots, filesystem paths or credentials.
CREATE TABLE IF NOT EXISTS device_activity_events (
  device_id TEXT NOT NULL REFERENCES monitor_devices(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_time INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  tool_name TEXT NOT NULL CHECK(length(tool_name) BETWEEN 2 AND 64),
  outcome TEXT NOT NULL CHECK(outcome IN ('ok','error')),
  duration_ms INTEGER NOT NULL CHECK(duration_ms BETWEEN 0 AND 300000),
  PRIMARY KEY(device_id,event_id)
);
CREATE INDEX IF NOT EXISTS idx_device_activity_owner_time
  ON device_activity_events(owner_user_id,received_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_activity_device_time
  ON device_activity_events(device_id,received_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_activity_expiry
  ON device_activity_events(received_at);
-- Retention is capped at 7 days. Ingestion prunes old events; a Cloudflare cron
-- sweep can be configured separately so dormant devices do not retain data forever.
