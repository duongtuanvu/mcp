-- Monitor database only. No statements run against the provisioning registry.
ALTER TABLE users ADD COLUMN must_change_username INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN credential_nonce TEXT;
ALTER TABLE sessions ADD COLUMN scope TEXT NOT NULL DEFAULT 'account';
ALTER TABLE device_claims ADD COLUMN consume_nonce TEXT;
ALTER TABLE device_activity_events ADD COLUMN action_context TEXT;
ALTER TABLE device_activity_calls ADD COLUMN action_context TEXT;
CREATE TABLE device_setup_enrollments (
  provision_device_id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL UNIQUE REFERENCES monitor_devices(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE monitor_connections (
  device_id TEXT PRIMARY KEY REFERENCES monitor_devices(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mcp_url TEXT NOT NULL,
  token_cipher TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE setup_login_tickets (
  id_hash TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES monitor_devices(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  used_nonce TEXT
);
CREATE INDEX idx_setup_ticket_expiry ON setup_login_tickets(expires_at);
CREATE TABLE device_request_nonces (
  provision_device_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(provision_device_id,request_id)
);
