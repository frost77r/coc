-- 传奇杯热门流派榜聚合快照（离线定时采样写入，前端只读秒开）
CREATE TABLE IF NOT EXISTS meta_army_snapshots (
  snapshot_key TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'live',
  sample_date TEXT NOT NULL,
  players_sampled INTEGER NOT NULL DEFAULT 0,
  battles_analyzed INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_meta_army_snapshots_updated
  ON meta_army_snapshots(updated_at DESC);
