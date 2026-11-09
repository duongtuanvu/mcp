-- LinSuMi V4 Phase 7: admin-controlled releases and PC health (additive).

CREATE TABLE IF NOT EXISTS linsumi_releases (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL,
  channel TEXT NOT NULL,
  platform TEXT NOT NULL,
  architecture TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  minimum_supported_version TEXT,
  artifact_url TEXT NOT NULL,
  artifact_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  signature TEXT NOT NULL,
  signing_key_id TEXT NOT NULL,
  update_type TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_linsumi_releases_channel ON linsumi_releases(channel, published_at DESC);

CREATE TABLE IF NOT EXISTS linsumi_release_rollouts (
  release_id TEXT PRIMARY KEY REFERENCES linsumi_releases(id),
  channel TEXT NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0,
  rollout_percent INTEGER NOT NULL DEFAULT 0,
  pilot_device_ids_json TEXT NOT NULL DEFAULT '[]',
  failure_threshold INTEGER NOT NULL DEFAULT 10,
  failure_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pc_update_state (
  device_id TEXT PRIMARY KEY REFERENCES monitor_devices(id),
  provision_device_id TEXT NOT NULL,
  update_status TEXT NOT NULL DEFAULT 'idle',
  current_version TEXT,
  target_release_id TEXT,
  target_version TEXT,
  last_check_at INTEGER,
  last_download_at INTEGER,
  last_apply_at INTEGER,
  last_success_at INTEGER,
  last_failure_at INTEGER,
  last_error_code TEXT,
  pinned_hold INTEGER NOT NULL DEFAULT 0,
  state_json TEXT,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pc_update_provision ON pc_update_state(provision_device_id);

CREATE TABLE IF NOT EXISTS pc_health_reports (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES monitor_devices(id),
  owner_user_id TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  reported_at INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  current_version TEXT,
  update_status TEXT,
  doctor_ok INTEGER,
  online INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_pc_health_device_time ON pc_health_reports(device_id, reported_at DESC);
CREATE INDEX IF NOT EXISTS idx_pc_health_owner ON pc_health_reports(owner_user_id, reported_at DESC);

CREATE TABLE IF NOT EXISTS release_admin_audit (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  release_id TEXT,
  actor TEXT NOT NULL,
  detail_json TEXT,
  created_at INTEGER NOT NULL
);
