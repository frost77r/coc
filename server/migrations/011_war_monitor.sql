-- 国服部落战只读监控快照与成员状态表
CREATE TABLE IF NOT EXISTS war_monitor_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL DEFAULT '',
  our_clan TEXT NOT NULL DEFAULT '',
  opp_clan TEXT NOT NULL DEFAULT '',
  phase TEXT NOT NULL DEFAULT 'unknown',
  phase_raw TEXT NOT NULL DEFAULT '',
  remaining_sec INTEGER,
  countdown_raw TEXT NOT NULL DEFAULT '',
  member_count INTEGER NOT NULL DEFAULT 0,
  not_attacked_count INTEGER NOT NULL DEFAULT 0,
  alert TEXT NOT NULL DEFAULT '',
  captured_at INTEGER NOT NULL,
  raw_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_war_monitor_snapshots_clan_time
  ON war_monitor_snapshots(clan_tag, captured_at DESC);

CREATE TABLE IF NOT EXISTS war_monitor_members (
  clan_tag TEXT NOT NULL,
  pos INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  attacks_left INTEGER NOT NULL DEFAULT 0,
  stars_text TEXT NOT NULL DEFAULT '',
  attacks_raw TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (clan_tag, pos)
);

CREATE TABLE IF NOT EXISTS war_monitor_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL DEFAULT '',
  alert_type TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_war_monitor_alerts_time
  ON war_monitor_alerts(created_at DESC);
