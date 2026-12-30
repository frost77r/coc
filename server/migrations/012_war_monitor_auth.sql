-- 国服部落战多设备鉴权与多部落管理权限表
CREATE TABLE IF NOT EXISTS war_monitor_devices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_openid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL DEFAULT '',
  allowed_clans TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'enabled',
  last_seen_at INTEGER NOT NULL DEFAULT 0,
  last_clan_tag TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_war_monitor_devices_owner
  ON war_monitor_devices(owner_openid, created_at DESC);

CREATE TABLE IF NOT EXISTS war_monitor_clans (
  clan_tag TEXT PRIMARY KEY,
  clan_name TEXT NOT NULL DEFAULT '',
  owner_openid TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'invite',
  invite_code TEXT NOT NULL DEFAULT '',
  custom_badge_url TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_war_monitor_clans_owner
  ON war_monitor_clans(owner_openid, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_war_monitor_clans_invite
  ON war_monitor_clans(invite_code);

CREATE TABLE IF NOT EXISTS war_monitor_clan_viewers (
  clan_tag TEXT NOT NULL,
  openid TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (clan_tag, openid)
);

CREATE INDEX IF NOT EXISTS idx_war_monitor_viewers_openid
  ON war_monitor_clan_viewers(openid, joined_at DESC);
