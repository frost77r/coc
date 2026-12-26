-- 008: 多账号升级完工提醒与微信订阅消息配额表
CREATE TABLE IF NOT EXISTS upgrade_reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  openid TEXT NOT NULL,
  player_tag TEXT NOT NULL,
  player_name TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT 'global',
  item_key TEXT NOT NULL,
  item_name TEXT NOT NULL,
  from_lv INTEGER NOT NULL DEFAULT 0,
  to_lv INTEGER NOT NULL DEFAULT 0,
  track_label TEXT NOT NULL DEFAULT '',
  export_ts INTEGER NOT NULL DEFAULT 0,
  finish_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | sent | dismissed | superseded | expired
  sent_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(openid, player_tag, item_key, finish_at_ms)
);

CREATE INDEX IF NOT EXISTS idx_upgrade_reminders_due
  ON upgrade_reminders(status, finish_at_ms);

CREATE INDEX IF NOT EXISTS idx_upgrade_reminders_user
  ON upgrade_reminders(openid, player_tag, status, finish_at_ms);

CREATE TABLE IF NOT EXISTS upgrade_subscribe_quotas (
  openid TEXT NOT NULL,
  template_id TEXT NOT NULL,
  remaining_quota INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  last_subscribed_at INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (openid, template_id)
);
