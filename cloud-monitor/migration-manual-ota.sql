-- Manual OTA gate. Deploy on Monitor D1 BEFORE deploying the Worker.
-- A single D1 transaction serializes job admission and manual-update approval.
CREATE TABLE IF NOT EXISTS pc_manual_update_requests (
  device_id TEXT PRIMARY KEY REFERENCES monitor_devices(id),
  release_id TEXT NOT NULL REFERENCES linsumi_releases(id),
  current_version TEXT NOT NULL,
  target_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('approved','installing','completed','failed','cancelled')),
  requested_by TEXT NOT NULL REFERENCES users(id),
  requested_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  last_error_code TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pc_manual_update_status
  ON pc_manual_update_requests(status,updated_at);

-- Never admit a new job while an explicitly approved Core update has the PC.
CREATE TRIGGER IF NOT EXISTS trg_pc_manual_update_block_new_job
BEFORE INSERT ON ai_jobs
WHEN NEW.status IN ('queued','claimed','running','waiting_approval','verifying')
  AND EXISTS (
    SELECT 1 FROM pc_manual_update_requests u
    WHERE u.device_id=NEW.device_id
      AND (u.status='installing' OR (u.status='approved' AND u.expires_at>unixepoch()))
  )
BEGIN
  SELECT RAISE(ABORT,'PC_UPDATE_IN_PROGRESS');
END;

-- A job in a terminal state cannot resume while Core owns the update gate.
CREATE TRIGGER IF NOT EXISTS trg_pc_manual_update_block_resume
BEFORE UPDATE OF status ON ai_jobs
WHEN NEW.status IN ('queued','claimed','running','waiting_approval','verifying')
  AND OLD.status NOT IN ('queued','claimed','running','waiting_approval','verifying')
  AND EXISTS (
    SELECT 1 FROM pc_manual_update_requests u
    WHERE u.device_id=NEW.device_id
      AND (u.status='installing' OR (u.status='approved' AND u.expires_at>unixepoch()))
  )
BEGIN
  SELECT RAISE(ABORT,'PC_UPDATE_IN_PROGRESS');
END;

-- Race-safe: approval and new-job insertion use mutually exclusive gates.
CREATE TRIGGER IF NOT EXISTS trg_pc_manual_update_block_busy_pc_insert
BEFORE INSERT ON pc_manual_update_requests
WHEN NEW.status='approved' AND EXISTS (
  SELECT 1 FROM ai_jobs j WHERE j.device_id=NEW.device_id
    AND j.status IN ('queued','claimed','running','waiting_approval','verifying')
)
BEGIN
  SELECT RAISE(ABORT,'PC_JOBS_ACTIVE');
END;

CREATE TRIGGER IF NOT EXISTS trg_pc_manual_update_block_busy_pc_update
BEFORE UPDATE OF status ON pc_manual_update_requests
WHEN NEW.status='approved' AND EXISTS (
  SELECT 1 FROM ai_jobs j WHERE j.device_id=NEW.device_id
    AND j.status IN ('queued','claimed','running','waiting_approval','verifying')
)
BEGIN
  SELECT RAISE(ABORT,'PC_JOBS_ACTIVE');
END;
