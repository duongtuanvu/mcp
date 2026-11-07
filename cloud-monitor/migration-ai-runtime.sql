-- Run once against the Monitor D1 (not provisioner) before Worker deploy.
CREATE TABLE IF NOT EXISTS ai_runtime_settings(
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 pi_enabled INTEGER NOT NULL DEFAULT 0 CHECK(pi_enabled IN(0,1)),
 updated_at INTEGER NOT NULL);
INSERT OR IGNORE INTO ai_runtime_settings(singleton,pi_enabled,updated_at) VALUES(1,0,unixepoch());
ALTER TABLE ai_jobs ADD COLUMN ai_runtime TEXT CHECK(ai_runtime IN('codex','claude','pi'));
UPDATE ai_jobs SET ai_runtime=CASE ai_provider WHEN 'anthropic' THEN 'claude' ELSE 'codex' END
 WHERE ai_runtime IS NULL;
