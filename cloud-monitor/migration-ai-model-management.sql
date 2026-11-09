-- Cloud Monitor D1 only. One-time migration (not for the provisioning database).
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin','member'));
CREATE TABLE IF NOT EXISTS ai_providers(
 id TEXT PRIMARY KEY CHECK(id IN ('openai','anthropic','google')),
 label TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 last_sync_at INTEGER);
INSERT OR IGNORE INTO ai_providers(id,label,enabled) VALUES
 ('openai','ChatGPT',1),('anthropic','Claude',1),('google','Gemini',1);
CREATE TABLE IF NOT EXISTS ai_models(
 provider TEXT NOT NULL REFERENCES ai_providers(id),
 model TEXT NOT NULL, display_name TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 verified_at INTEGER, updated_at INTEGER NOT NULL,
 PRIMARY KEY(provider,model));
CREATE TABLE IF NOT EXISTS ai_global_default(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 provider TEXT REFERENCES ai_providers(id),
 model TEXT,updated_at INTEGER NOT NULL,
 CHECK((provider IS NULL AND model IS NULL) OR (provider IS NOT NULL AND model IS NOT NULL)));
CREATE TABLE IF NOT EXISTS user_ai_model(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 provider TEXT NOT NULL,model TEXT NOT NULL,updated_at INTEGER NOT NULL,
 FOREIGN KEY(provider,model) REFERENCES ai_models(provider,model));
ALTER TABLE ai_jobs ADD COLUMN ai_provider TEXT;
ALTER TABLE ai_jobs ADD COLUMN ai_model TEXT;
-- Legacy initial default preserves the current Codex-only runtime until an admin refreshes the official catalog.
INSERT OR IGNORE INTO ai_models(provider,model,display_name,enabled,verified_at,updated_at)
 VALUES('openai','gpt-5.6-terra','gpt-5.6-terra (legacy)',1,NULL,unixepoch());
INSERT OR IGNORE INTO ai_global_default(singleton,provider,model,updated_at)
 VALUES(1,'openai','gpt-5.6-terra',unixepoch());
UPDATE ai_jobs SET ai_provider='openai',ai_model='gpt-5.6-terra' WHERE ai_provider IS NULL AND ai_model IS NULL;
-- REQUIRED: promote your real existing admin user before deploying Worker.
-- Run separately after replacing YOUR_ADMIN_USERNAME:
-- UPDATE users SET role='admin' WHERE username='YOUR_ADMIN_USERNAME';
