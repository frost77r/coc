-- Phase 2: 工具箱云同步（配兵收藏库、阵型库）与玩家每日趋势快照

CREATE TABLE IF NOT EXISTS coc_saved_armies (
  id TEXT PRIMARY KEY,
  _openid TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'legend',
  code TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  sourceText TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(_openid, code)
);
CREATE INDEX IF NOT EXISTS idx_saved_armies_owner ON coc_saved_armies(_openid, updated_at DESC);

CREATE TABLE IF NOT EXISTS coc_saved_layouts (
  id TEXT PRIMARY KEY,
  _openid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'fun',
  link TEXT NOT NULL,
  imageUrl TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(_openid, link)
);
CREATE INDEX IF NOT EXISTS idx_saved_layouts_owner ON coc_saved_layouts(_openid, updated_at DESC);

CREATE TABLE IF NOT EXISTS coc_player_snapshots (
  playerTag TEXT NOT NULL,
  snapDate TEXT NOT NULL,
  trophies INTEGER NOT NULL DEFAULT 0,
  bestTrophies INTEGER NOT NULL DEFAULT 0,
  warStars INTEGER NOT NULL DEFAULT 0,
  attackWins INTEGER NOT NULL DEFAULT 0,
  donations INTEGER NOT NULL DEFAULT 0,
  townHallLevel INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (playerTag, snapDate)
);
CREATE INDEX IF NOT EXISTS idx_player_snapshots_tag_date ON coc_player_snapshots(playerTag, snapDate DESC);
