-- SQLite schema for the 18 migrated CloudBase collections.
CREATE TABLE IF NOT EXISTS coc_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  _openid TEXT NOT NULL UNIQUE,
  nickName TEXT NOT NULL DEFAULT '',
  avatarUrl TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  session_key TEXT,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coc_users_updated ON coc_users(updated_at);

CREATE TABLE IF NOT EXISTS coc_user_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  _openid TEXT NOT NULL UNIQUE,
  defaultPlayerTag TEXT NOT NULL DEFAULT '',
  defaultClanTag TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_settings_openid ON coc_user_settings(_openid);

CREATE TABLE IF NOT EXISTS coc_player_bindings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  _openid TEXT NOT NULL,
  playerTag TEXT NOT NULL,
  playerName TEXT NOT NULL DEFAULT '', townHallLevel INTEGER NOT NULL DEFAULT 0,
  trophies INTEGER NOT NULL DEFAULT 0, expLevel INTEGER NOT NULL DEFAULT 0,
  clanTag TEXT NOT NULL DEFAULT '', clanName TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT '', warPreference TEXT NOT NULL DEFAULT '',
  heroes_json TEXT NOT NULL DEFAULT '[]', heroTotalLevel INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0, verifyStatus TEXT NOT NULL DEFAULT '',
  bindType TEXT NOT NULL DEFAULT 'follow', canViewRankedDetail INTEGER NOT NULL DEFAULT 0,
  rawPlayerSnapshot_json TEXT NOT NULL DEFAULT '{}', isDefault INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, lastSyncAt INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_player_binding ON coc_player_bindings(_openid, playerTag);
CREATE INDEX IF NOT EXISTS idx_player_bindings_openid ON coc_player_bindings(_openid, isDefault, updated_at);

CREATE TABLE IF NOT EXISTS coc_clan_bindings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  _openid TEXT NOT NULL, clanTag TEXT NOT NULL, clanName TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'follow', description TEXT NOT NULL DEFAULT '', clanType TEXT NOT NULL DEFAULT '',
  clanLevel INTEGER NOT NULL DEFAULT 0, members INTEGER NOT NULL DEFAULT 0, warLeague TEXT NOT NULL DEFAULT '',
  requiredTrophies INTEGER NOT NULL DEFAULT 0, clanPoints INTEGER NOT NULL DEFAULT 0,
  clanBuilderBasePoints INTEGER NOT NULL DEFAULT 0, warFrequency TEXT NOT NULL DEFAULT '',
  warWinStreak INTEGER NOT NULL DEFAULT 0, warWins INTEGER NOT NULL DEFAULT 0, warTies INTEGER NOT NULL DEFAULT 0,
  warLosses INTEGER NOT NULL DEFAULT 0, isWarLogPublic INTEGER NOT NULL DEFAULT 0, capitalHallLevel INTEGER NOT NULL DEFAULT 0,
  labels_json TEXT NOT NULL DEFAULT '[]', badgeUrl TEXT NOT NULL DEFAULT '', badgeUrls_json TEXT NOT NULL DEFAULT '{}',
  rawClanSnapshot_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_clan_binding ON coc_clan_bindings(_openid, clanTag);
CREATE INDEX IF NOT EXISTS idx_clan_bindings_openid ON coc_clan_bindings(_openid, type, updated_at);

CREATE TABLE IF NOT EXISTS clan_groups (
  id TEXT PRIMARY KEY, _openid TEXT, ownerOpenid TEXT, groupName TEXT NOT NULL DEFAULT '', groupTag TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', avatarUrl TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active',
  joinApprovalRequired INTEGER NOT NULL DEFAULT 0, settings_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clan_groups_owner ON clan_groups(ownerOpenid, status);

CREATE TABLE IF NOT EXISTS clan_group_members (
  id TEXT PRIMARY KEY, groupId TEXT NOT NULL, _openid TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member',
  status TEXT NOT NULL DEFAULT 'active', nickname TEXT NOT NULL DEFAULT '', avatarUrl TEXT NOT NULL DEFAULT '',
  profile_json TEXT NOT NULL DEFAULT '{}', joinedAt INTEGER, leftAt INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_member ON clan_group_members(groupId, _openid);
CREATE INDEX IF NOT EXISTS idx_group_members_user ON clan_group_members(_openid, status);

CREATE TABLE IF NOT EXISTS clan_group_clans (
  id TEXT PRIMARY KEY, groupId TEXT NOT NULL, clanTag TEXT NOT NULL, clanName TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'branch', status TEXT NOT NULL DEFAULT 'active', clan_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_clan ON clan_group_clans(groupId, clanTag);

CREATE TABLE IF NOT EXISTS clan_group_invites (
  id TEXT PRIMARY KEY, groupId TEXT NOT NULL, inviteCode TEXT NOT NULL UNIQUE, inviterOpenid TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member', maxUses INTEGER NOT NULL DEFAULT 0, usedCount INTEGER NOT NULL DEFAULT 0,
  expiresAt INTEGER, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_group_invites_group ON clan_group_invites(groupId, status);

CREATE TABLE IF NOT EXISTS clan_group_join_requests (
  id TEXT PRIMARY KEY, groupId TEXT NOT NULL, _openid TEXT NOT NULL, message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending', handledBy TEXT NOT NULL DEFAULT '', handledAt INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_join_requests_group ON clan_group_join_requests(groupId, status, created_at);

CREATE TABLE IF NOT EXISTS cwl_events (
  id TEXT PRIMARY KEY, _openid TEXT, groupId TEXT NOT NULL DEFAULT '', type TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '',
  season TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', signupDeadline TEXT, joinToken TEXT NOT NULL DEFAULT '',
  joinCode TEXT NOT NULL DEFAULT '', clanTags_json TEXT NOT NULL DEFAULT '[]', clans_json TEXT NOT NULL DEFAULT '[]',
  payload_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cwl_events_status ON cwl_events(status, signupDeadline);
CREATE INDEX IF NOT EXISTS idx_cwl_events_group ON cwl_events(groupId, status);

CREATE TABLE IF NOT EXISTS cwl_signups (
  id INTEGER PRIMARY KEY AUTOINCREMENT, _openid TEXT NOT NULL, eventId TEXT NOT NULL, eventTitle TEXT NOT NULL DEFAULT '', eventSeason TEXT NOT NULL DEFAULT '',
  playerTag TEXT NOT NULL, playerName TEXT NOT NULL DEFAULT '', townHallLevel INTEGER NOT NULL DEFAULT 0,
  apiPlayerName TEXT NOT NULL DEFAULT '', apiTownHallLevel INTEGER NOT NULL DEFAULT 0, apiHeroesForWar_json TEXT NOT NULL DEFAULT '[]', apiHeroTotalLevel INTEGER NOT NULL DEFAULT 0,
  heroesForWar_json TEXT NOT NULL DEFAULT '[]', heroTotalLevel INTEGER NOT NULL DEFAULT 0, availableHeroTotalLevel INTEGER NOT NULL DEFAULT 0,
  darkElixirMatchValue REAL, heroConfig TEXT NOT NULL DEFAULT '', leaguePreference TEXT NOT NULL DEFAULT '', leaguePreferenceText TEXT NOT NULL DEFAULT '',
  preferredClanTag TEXT NOT NULL DEFAULT '', preferredClanName TEXT NOT NULL DEFAULT '', preferredWarLeagueName TEXT NOT NULL DEFAULT '',
  signupClanTag TEXT NOT NULL DEFAULT '', signupClanName TEXT NOT NULL DEFAULT '', currentClanTag TEXT NOT NULL DEFAULT '', currentClanName TEXT NOT NULL DEFAULT '',
  matchedClanTag TEXT NOT NULL DEFAULT '', matchedClanName TEXT NOT NULL DEFAULT '', matchStatus TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  verified INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT '', adminReviewStatus TEXT NOT NULL DEFAULT '', targetClanTags_json TEXT NOT NULL DEFAULT '[]', targetClans_json TEXT NOT NULL DEFAULT '[]',
  groupId TEXT NOT NULL DEFAULT '', groupRoleAtSignup TEXT NOT NULL DEFAULT '', assignedClanTag TEXT NOT NULL DEFAULT '', assignedClanName TEXT NOT NULL DEFAULT '', assignedGroup TEXT NOT NULL DEFAULT '', assignedSource TEXT NOT NULL DEFAULT '', assignedAt INTEGER, assignedBy TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cwl_signup ON cwl_signups(eventId, playerTag);
CREATE INDEX IF NOT EXISTS idx_cwl_signups_user ON cwl_signups(_openid, created_at);
CREATE INDEX IF NOT EXISTS idx_cwl_signups_event ON cwl_signups(eventId, groupId);

CREATE TABLE IF NOT EXISTS cwl_note_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT, _openid TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_note_template ON cwl_note_templates(_openid, name);

CREATE TABLE IF NOT EXISTS coc_api_cache (
  cache_key TEXT PRIMARY KEY, action TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL, fetched_at_ms INTEGER NOT NULL, expires_at_ms INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_api_cache_expiry ON coc_api_cache(expires_at_ms);

CREATE TABLE IF NOT EXISTS cwl_report_cache (
  cache_key TEXT PRIMARY KEY, eventId TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL, expires_at_ms INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cwl_report_cache_event ON cwl_report_cache(eventId);

CREATE TABLE IF NOT EXISTS player_rank_battle_cache (
  cache_key TEXT PRIMARY KEY, playerTag TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL, expires_at_ms INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rank_battle_cache_player ON player_rank_battle_cache(playerTag);

CREATE TABLE IF NOT EXISTS player_info (
  id INTEGER PRIMARY KEY AUTOINCREMENT, playerTag TEXT NOT NULL UNIQUE, playerName TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL DEFAULT '{}',
  fetched_at_ms INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rank_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, playerTag TEXT NOT NULL DEFAULT '', season TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rank_logs_player ON rank_logs(playerTag, season);
