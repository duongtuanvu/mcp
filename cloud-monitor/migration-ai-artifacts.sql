-- AI output artifacts, private R2 objects, expires after 72 hours.
-- This migration is additive and must be applied before deploying the new Worker.
CREATE TABLE IF NOT EXISTS ai_job_artifacts (
 id TEXT PRIMARY KEY,
 job_id TEXT NOT NULL,
 owner_user_id TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE,
 file_name TEXT NOT NULL,
 mime TEXT NOT NULL,
 byte_size INTEGER NOT NULL,
 sha256 TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 UNIQUE(job_id,file_name),
 FOREIGN KEY(job_id) REFERENCES ai_jobs(id),
 FOREIGN KEY(owner_user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS ai_job_artifacts_owner ON ai_job_artifacts(owner_user_id,job_id,expires_at);
CREATE INDEX IF NOT EXISTS ai_job_artifacts_expiry ON ai_job_artifacts(expires_at);
