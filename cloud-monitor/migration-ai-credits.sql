CREATE TABLE IF NOT EXISTS ai_credit_settings (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 rate REAL NOT NULL CHECK(rate>0 AND rate<=1000),
 default_credit INTEGER NOT NULL CHECK(default_credit>=0 AND default_credit<=1000000000),
 updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO ai_credit_settings(singleton,rate,default_credit,updated_at)
 VALUES(1,1,1000,unixepoch());

CREATE TABLE IF NOT EXISTS ai_credit_wallets (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 balance_credits INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO ai_credit_wallets(user_id,balance_credits,created_at,updated_at)
 SELECT u.id,s.default_credit,unixepoch(),unixepoch() FROM users u CROSS JOIN ai_credit_settings s WHERE s.singleton=1;
CREATE TRIGGER IF NOT EXISTS ai_credit_wallet_new_user
 AFTER INSERT ON users
 BEGIN
  INSERT OR IGNORE INTO ai_credit_wallets(user_id,balance_credits,created_at,updated_at)
   SELECT NEW.id,default_credit,unixepoch(),unixepoch() FROM ai_credit_settings WHERE singleton=1;
 END;

CREATE TABLE IF NOT EXISTS ai_job_credit_rates (
 job_id TEXT PRIMARY KEY REFERENCES ai_jobs(id) ON DELETE CASCADE,
 owner_user_id TEXT NOT NULL REFERENCES users(id),
 rate REAL NOT NULL CHECK(rate>0),
 input_usd_per_million REAL NOT NULL,
 output_usd_per_million REAL NOT NULL,
 cache_read_usd_per_million REAL NOT NULL,
 created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_job_credit_charges (
 job_id TEXT PRIMARY KEY REFERENCES ai_jobs(id) ON DELETE CASCADE,
 owner_user_id TEXT NOT NULL REFERENCES users(id),
 input_tokens INTEGER NOT NULL,
 output_tokens INTEGER NOT NULL,
 cache_tokens INTEGER NOT NULL,
 cost_usd REAL NOT NULL,
 credits_charged INTEGER NOT NULL CHECK(credits_charged>=0),
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_job_credit_charges_user ON ai_job_credit_charges(owner_user_id,updated_at);
