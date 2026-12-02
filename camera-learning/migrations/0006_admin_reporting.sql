-- Reporting range indexes; no new personal data fields.
CREATE INDEX IF NOT EXISTS idx_admin_play_created ON play_results(created_at);
CREATE INDEX IF NOT EXISTS idx_admin_users_created ON users(created_at);
