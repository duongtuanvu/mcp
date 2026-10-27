-- LinSuMi V4 AI Jobs (Monitor D1 only). Additive; apply on staging after review — not production by default.

CREATE TABLE IF NOT EXISTS ai_jobs (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  device_id TEXT NOT NULL,
  provision_device_id TEXT NOT NULL,
  status TEXT NOT NULL,
  prompt TEXT NOT NULL,
  thread_id TEXT,
  resume_requested INTEGER NOT NULL DEFAULT 0,
  tool_profile TEXT DEFAULT 'file',
  idempotency_key TEXT,
  cancel_requested_at INTEGER,
  lease_generation INTEGER NOT NULL DEFAULT 0,
  leased_provision_device_id TEXT,
  lease_expires_at INTEGER,
  last_heartbeat_at INTEGER,
  event_sequence INTEGER NOT NULL DEFAULT 0,
  result_preview TEXT,
  error_code TEXT,
  usage_json TEXT,
  estimated_cost REAL,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  FOREIGN KEY (device_id) REFERENCES monitor_devices(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_jobs_idempotency
  ON ai_jobs(owner_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_jobs_device_status ON ai_jobs(device_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_owner ON ai_jobs(owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_job_events (
  job_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  source_seq INTEGER,
  PRIMARY KEY (job_id, seq),
  FOREIGN KEY (job_id) REFERENCES ai_jobs(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_job_events_source ON ai_job_events(job_id, source_seq) WHERE source_seq IS NOT NULL;

CREATE TABLE IF NOT EXISTS ai_agent_sessions (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  provision_device_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_agent_sessions_device ON ai_agent_sessions(device_id, expires_at);

CREATE TABLE IF NOT EXISTS ai_job_approvals (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  decision_nonce_hash TEXT,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  used_at INTEGER,
  FOREIGN KEY (job_id) REFERENCES ai_jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_ai_job_approvals_job ON ai_job_approvals(job_id, status);
