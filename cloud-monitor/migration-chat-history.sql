-- Additive history migration, run after migration-ai-jobs.sql.
CREATE TABLE IF NOT EXISTS ai_conversations (
 id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, device_id TEXT NOT NULL,
 title TEXT NOT NULL, thread_id TEXT, created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_owner ON ai_conversations(owner_user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS ai_conversation_jobs (
 job_id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL,
 continuation_thread_id TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_conversation_jobs ON ai_conversation_jobs(conversation_id,created_at);
CREATE TABLE IF NOT EXISTS ai_chat_results (
 job_id TEXT PRIMARY KEY, result_text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_agent_presence (
 device_id TEXT PRIMARY KEY, last_seen_at INTEGER NOT NULL
);
-- Backfill existing jobs as separate conversations. Only preview survives from old completions.
INSERT OR IGNORE INTO ai_conversations(id,owner_user_id,device_id,title,thread_id,created_at,updated_at)
 SELECT id,owner_user_id,device_id,substr(prompt,1,72),thread_id,created_at,coalesce(finished_at,created_at) FROM ai_jobs j
 WHERE NOT EXISTS (SELECT 1 FROM ai_conversation_jobs cj WHERE cj.job_id=j.id);
INSERT OR IGNORE INTO ai_conversation_jobs(job_id,conversation_id,continuation_thread_id,created_at)
 SELECT id,id,NULL,created_at FROM ai_jobs;
INSERT OR IGNORE INTO ai_chat_results(job_id,result_text)
 SELECT id,result_preview FROM ai_jobs WHERE result_preview IS NOT NULL;

-- Account preference and immutable conversation/job provider mapping.
-- Existing rows without mappings are Codex, preserving old sessions.
CREATE TABLE IF NOT EXISTS ai_provider_preferences (
  owner_user_id TEXT PRIMARY KEY, provider TEXT NOT NULL DEFAULT 'codex'
  CHECK(provider IN ('codex','claude'))
);
CREATE TABLE IF NOT EXISTS ai_conversation_providers (
  conversation_id TEXT PRIMARY KEY, provider TEXT NOT NULL DEFAULT 'codex'
  CHECK(provider IN ('codex','claude'))
);
CREATE TABLE IF NOT EXISTS ai_job_providers (
  job_id TEXT PRIMARY KEY, provider TEXT NOT NULL DEFAULT 'codex'
  CHECK(provider IN ('codex','claude'))
);
