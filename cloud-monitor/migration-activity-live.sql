-- Additive migration for signed lifecycle metadata; existing v1 events remain readable.
ALTER TABLE device_activity_events ADD COLUMN protocol_version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE device_activity_events ADD COLUMN event_type TEXT NOT NULL DEFAULT 'completed';
ALTER TABLE device_activity_events ADD COLUMN call_id TEXT;
ALTER TABLE device_activity_events ADD COLUMN client_kind TEXT;
ALTER TABLE device_activity_events ADD COLUMN session_tag TEXT;
CREATE TABLE device_activity_calls (
  device_id TEXT NOT NULL REFERENCES monitor_devices(id) ON DELETE CASCADE,
  call_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provision_device_id TEXT NOT NULL,
  client_kind TEXT NOT NULL,
  session_tag TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('running','ok','error')),
  duration_ms INTEGER NOT NULL,
  finished_at INTEGER,
  PRIMARY KEY(device_id,call_id)
);
CREATE INDEX idx_activity_calls_owner ON device_activity_calls(owner_user_id,last_seen_at DESC);
CREATE INDEX idx_activity_calls_expiry ON device_activity_calls(last_seen_at);
CREATE TABLE device_monitor_presence (
  device_id TEXT PRIMARY KEY REFERENCES monitor_devices(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provision_device_id TEXT NOT NULL,
  received_at INTEGER NOT NULL
);
