-- 013: 国服只读监控第一梯队全套能力 + 国服排行榜
-- 包含：部落战自动归档、部落战历史记录、部落详情与50人成员/捐兵快照、入退部变动日志、CWL 7轮联赛、都城突袭周末、国服Top200排行榜

CREATE TABLE IF NOT EXISTS war_monitor_war_archive (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL,
  war_key TEXT NOT NULL,
  end_epoch INTEGER,
  phase TEXT NOT NULL DEFAULT 'battle_day',
  result TEXT NOT NULL DEFAULT '',
  team_size INTEGER NOT NULL DEFAULT 0,
  attacks_per_member INTEGER NOT NULL DEFAULT 2,
  our_clan TEXT NOT NULL DEFAULT '',
  our_clan_level INTEGER NOT NULL DEFAULT 0,
  our_badge_id INTEGER NOT NULL DEFAULT 0,
  our_stars INTEGER NOT NULL DEFAULT 0,
  our_destruction REAL NOT NULL DEFAULT 0,
  our_attacks_used INTEGER NOT NULL DEFAULT 0,
  opp_clan TEXT NOT NULL DEFAULT '',
  opp_clan_tag TEXT NOT NULL DEFAULT '',
  opp_clan_level INTEGER NOT NULL DEFAULT 0,
  opp_badge_id INTEGER NOT NULL DEFAULT 0,
  opp_stars INTEGER NOT NULL DEFAULT 0,
  opp_destruction REAL NOT NULL DEFAULT 0,
  opp_attacks_used INTEGER NOT NULL DEFAULT 0,
  members_json TEXT NOT NULL DEFAULT '[]',
  enemy_members_json TEXT NOT NULL DEFAULT '[]',
  captured_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(clan_tag, war_key)
);

CREATE INDEX IF NOT EXISTS idx_wm_archive_clan_time ON war_monitor_war_archive(clan_tag, end_epoch DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS war_monitor_war_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL,
  end_time TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT '',
  team_size INTEGER NOT NULL DEFAULT 0,
  attacks_per_member INTEGER NOT NULL DEFAULT 2,
  opp_tag TEXT NOT NULL DEFAULT '',
  opp_name TEXT NOT NULL DEFAULT '',
  opp_badge_id INTEGER NOT NULL DEFAULT 0,
  opp_level INTEGER NOT NULL DEFAULT 0,
  our_stars INTEGER NOT NULL DEFAULT 0,
  opp_stars INTEGER NOT NULL DEFAULT 0,
  our_destruction REAL NOT NULL DEFAULT 0,
  opp_destruction REAL NOT NULL DEFAULT 0,
  raw_json TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL,
  UNIQUE(clan_tag, end_time, opp_name)
);

CREATE INDEX IF NOT EXISTS idx_wm_warlog_clan_time ON war_monitor_war_log(clan_tag, end_time DESC);

CREATE TABLE IF NOT EXISTS war_monitor_clan_rosters (
  clan_tag TEXT PRIMARY KEY,
  clan_name TEXT NOT NULL DEFAULT '',
  clan_level INTEGER NOT NULL DEFAULT 0,
  badge_id INTEGER NOT NULL DEFAULT 0,
  badge_url TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  clan_points INTEGER NOT NULL DEFAULT 0,
  clan_builder_base_points INTEGER NOT NULL DEFAULT 0,
  clan_capital_points INTEGER NOT NULL DEFAULT 0,
  war_wins INTEGER NOT NULL DEFAULT 0,
  war_win_streak INTEGER NOT NULL DEFAULT 0,
  members_count INTEGER NOT NULL DEFAULT 0,
  capital_hall_level INTEGER NOT NULL DEFAULT 0,
  clan_json TEXT NOT NULL DEFAULT '{}',
  members_json TEXT NOT NULL DEFAULT '[]',
  captured_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS war_monitor_roster_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL,
  event_type TEXT NOT NULL,
  player_tag TEXT NOT NULL DEFAULT '',
  player_name TEXT NOT NULL DEFAULT '',
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wm_roster_events_clan_time ON war_monitor_roster_events(clan_tag, created_at DESC);

CREATE TABLE IF NOT EXISTS war_monitor_cwl_seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL,
  season TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'inWar',
  group_json TEXT NOT NULL DEFAULT '{}',
  wars_json TEXT NOT NULL DEFAULT '{}',
  captured_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(clan_tag, season)
);

CREATE INDEX IF NOT EXISTS idx_wm_cwl_clan_season ON war_monitor_cwl_seasons(clan_tag, season DESC);

CREATE TABLE IF NOT EXISTS war_monitor_raid_seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  clan_tag TEXT NOT NULL,
  season_key TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'ongoing',
  start_time TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  capital_total_loot INTEGER NOT NULL DEFAULT 0,
  raids_completed INTEGER NOT NULL DEFAULT 0,
  total_attacks INTEGER NOT NULL DEFAULT 0,
  enemy_districts_destroyed INTEGER NOT NULL DEFAULT 0,
  offensive_reward INTEGER NOT NULL DEFAULT 0,
  defensive_reward INTEGER NOT NULL DEFAULT 0,
  members_json TEXT NOT NULL DEFAULT '[]',
  raw_json TEXT NOT NULL DEFAULT '{}',
  captured_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(clan_tag, season_key)
);

CREATE INDEX IF NOT EXISTS idx_wm_raid_clan_time ON war_monitor_raid_seasons(clan_tag, start_time DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS war_monitor_rankings (
  board_type TEXT PRIMARY KEY,
  season TEXT NOT NULL DEFAULT '',
  item_count INTEGER NOT NULL DEFAULT 0,
  items_json TEXT NOT NULL DEFAULT '[]',
  captured_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
