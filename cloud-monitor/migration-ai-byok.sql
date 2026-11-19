-- Cloud Monitor D1 only. Apply BEFORE deploying BYOK Worker/PC Agent.
-- Never run against provisioning D1.
CREATE TABLE IF NOT EXISTS ai_user_api_keys (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 provider TEXT NOT NULL CHECK(provider IN ('openai','anthropic','google')),
 key_version TEXT NOT NULL,
 cipher_hex TEXT NOT NULL,
 iv_hex TEXT NOT NULL,
 models_json TEXT NOT NULL DEFAULT '[]',
 models_updated_at INTEGER,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,provider)
);
CREATE TABLE IF NOT EXISTS ai_user_byok_settings (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 provider TEXT CHECK(provider IN ('openai','anthropic','google')),
 model TEXT,
 updated_at INTEGER NOT NULL
);
ALTER TABLE ai_jobs ADD COLUMN api_source TEXT NOT NULL DEFAULT 'app' CHECK(api_source IN ('app','byok'));
ALTER TABLE ai_jobs ADD COLUMN byok_key_version TEXT;
CREATE INDEX IF NOT EXISTS idx_ai_user_api_keys_user ON ai_user_api_keys(user_id);
