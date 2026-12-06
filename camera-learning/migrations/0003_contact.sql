-- Public adult-only support inbox; no relation to child profiles.
CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  email TEXT,
  topic TEXT NOT NULL CHECK(topic IN ('feedback','camera','game','account','other')),
  message TEXT NOT NULL CHECK(length(message) BETWEEN 10 AND 2000),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS contact_messages_created_at ON contact_messages(created_at);
