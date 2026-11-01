CREATE TABLE IF NOT EXISTS ai_workflows (
 id TEXT PRIMARY KEY,
 owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 slug TEXT NOT NULL,
 description TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 version INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 deleted_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_workflow_slug ON ai_workflows(owner_user_id,slug) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_ai_workflow_owner ON ai_workflows(owner_user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS ai_workflow_admin_policy (
 id TEXT PRIMARY KEY CHECK(id='execution'),
 prompt TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL
);
ALTER TABLE ai_jobs ADD COLUMN workflow_snapshot TEXT;
