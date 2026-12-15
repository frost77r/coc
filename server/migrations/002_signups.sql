-- Legacy leagueBattleService reads the separate `signups` collection.
CREATE TABLE IF NOT EXISTS signups (
  id TEXT PRIMARY KEY,
  eventId TEXT NOT NULL DEFAULT '',
  playerTag TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signups_event_status ON signups(eventId, status);
CREATE INDEX IF NOT EXISTS idx_signups_player ON signups(playerTag);
