-- One-use, short-lived WebSocket connection tickets.
CREATE TABLE IF NOT EXISTS ai_ws_tickets (
 token_hash TEXT PRIMARY KEY,
 device_id TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_ws_tickets_expiry ON ai_ws_tickets(expires_at);
