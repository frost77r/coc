-- API 代理服务 - 数据库初始化脚本
-- 使用 SQLite，轻量级，适合初期用户规模

-- 用户表
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  plan TEXT DEFAULT 'free' CHECK(plan IN ('free', 'basic', 'pro', 'enterprise')),
  api_key TEXT UNIQUE,
  monthly_quota INTEGER DEFAULT 50,
  used_this_month INTEGER DEFAULT 0,
  reset_day INTEGER DEFAULT 1, -- 每月重置日
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- 调用日志表
CREATE TABLE IF NOT EXISTS api_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  api_key TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  method TEXT DEFAULT 'GET',
  status_code INTEGER,
  response_time_ms INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 支付记录表
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL, -- 分
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed', 'refunded')),
  payment_method TEXT,
  transaction_id TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  paid_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_api_logs_user_id ON api_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_api_logs_api_key ON api_logs(api_key);
CREATE INDEX IF NOT EXISTS idx_api_logs_created_at ON api_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_users_api_key ON users(api_key);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- 插入默认管理员
INSERT OR IGNORE INTO users (email, password_hash, plan, monthly_quota, api_key)
VALUES ('admin@cochelper.com', 'admin_hash_placeholder', 'enterprise', 999999, 'admin_key_placeholder');

-- 套餐配置
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  monthly_quota INTEGER NOT NULL,
  price_cents INTEGER NOT NULL,
  description TEXT
);

INSERT OR IGNORE INTO plans (name, display_name, monthly_quota, price_cents, description) VALUES
  ('free', '免费试用', 50, 0, '每天50次免费调用'),
  ('basic', '基础版', 1000, 1000, '每月1000次调用，¥10/月'),
  ('pro', '专业版', 5000, 3000, '每月5000次调用，¥30/月'),
  ('enterprise', '企业版', 30000, 10000, '每月30000次调用，¥100/月');
