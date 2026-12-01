-- Additive migration: safe to apply while the previous Worker version is still serving traffic.
-- Child profile: gender drives the 3D hero, avatar replaces the per-device localStorage choice,
-- daily_limit_min / break_every_min are parent-controlled play-time settings (0 = off).
ALTER TABLE profiles ADD COLUMN gender TEXT NOT NULL DEFAULT 'boy' CHECK(gender IN ('boy','girl'));
ALTER TABLE profiles ADD COLUMN avatar INTEGER NOT NULL DEFAULT -1;
ALTER TABLE profiles ADD COLUMN daily_limit_min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN break_every_min INTEGER NOT NULL DEFAULT 15;
-- 1 = the game raises/lowers the question level by itself, starting from the parent's chosen level.
ALTER TABLE profiles ADD COLUMN auto_level INTEGER NOT NULL DEFAULT 1;

-- Results: which game mode produced the row, and how many camera movements the child performed.
ALTER TABLE play_results ADD COLUMN mode TEXT NOT NULL DEFAULT 'arena';
ALTER TABLE play_results ADD COLUMN moves INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_results_user_created ON play_results(user_id,created_at DESC);

-- Per-child world state (coins, outfits, cars, houses, learning stats, review queue) synced across devices.
CREATE TABLE IF NOT EXISTS profile_state (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profile_state_user ON profile_state(user_id);
