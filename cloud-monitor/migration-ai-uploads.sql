CREATE TABLE IF NOT EXISTS ai_uploads (
 id TEXT PRIMARY KEY,owner_user_id TEXT NOT NULL,object_key TEXT NOT NULL UNIQUE,
 file_name TEXT NOT NULL,mime TEXT NOT NULL,byte_size INTEGER NOT NULL,
 sha256 TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,job_id TEXT,
 FOREIGN KEY (owner_user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS ai_uploads_user ON ai_uploads(owner_user_id,job_id,expires_at);
CREATE INDEX IF NOT EXISTS ai_uploads_job ON ai_uploads(job_id);
CREATE INDEX IF NOT EXISTS ai_uploads_expiry ON ai_uploads(expires_at);
