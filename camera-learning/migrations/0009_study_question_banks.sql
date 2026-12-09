CREATE TABLE IF NOT EXISTS study_question_source (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO study_question_source (id, enabled, updated_at) VALUES (1, 0, 0);

CREATE TABLE IF NOT EXISTS study_question_files (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  question_count INTEGER NOT NULL CHECK (question_count > 0),
  updated_at INTEGER NOT NULL
);
