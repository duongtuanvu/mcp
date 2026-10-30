-- Apply on existing Monitor D1 before enabling Claude.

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
