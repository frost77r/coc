/**
 * API 代理服务 - 用户管理、API 限流、用量统计
 * 使用 better-sqlite3（同步API，更稳定）
 */

const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'data', 'api-proxy.db');

let db = null;

// ========== 数据库初始化 ==========

function getDb() {
  if (db) return db;
  
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  
  // 初始化表结构
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      plan TEXT DEFAULT 'free' CHECK(plan IN ('free', 'basic', 'pro', 'enterprise')),
      api_key TEXT UNIQUE,
      monthly_quota INTEGER DEFAULT 50,
      used_this_month INTEGER DEFAULT 0,
      reset_day INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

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

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed', 'refunded')),
      payment_method TEXT,
      transaction_id TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      paid_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      monthly_quota INTEGER NOT NULL,
      price_cents INTEGER NOT NULL,
      description TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_api_logs_user_id ON api_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_api_logs_api_key ON api_logs(api_key);
    CREATE INDEX IF NOT EXISTS idx_users_api_key ON users(api_key);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

    INSERT OR IGNORE INTO plans (name, display_name, monthly_quota, price_cents, description) VALUES
      ('free', '免费试用', 50, 0, '每月50次免费调用'),
      ('basic', '基础版', 1000, 1000, '每月1000次调用，¥10/月'),
      ('pro', '专业版', 5000, 3000, '每月5000次调用，¥30/月'),
      ('enterprise', '企业版', 30000, 10000, '每月30000次调用，¥100/月');
  `);
  
  return db;
}

// ========== 用户管理 ==========

function generateApiKey() {
  return 'coc_' + crypto.randomBytes(32).toString('hex');
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(password + 'coc_salt_2026').digest('hex');
}

function createUser(email, password) {
  const db = getDb();
  const passwordHash = hashPassword(password);
  const apiKey = generateApiKey();
  
  try {
    const stmt = db.prepare(
      'INSERT INTO users (email, password_hash, api_key, plan, monthly_quota) VALUES (?, ?, ?, ?, ?)'
    );
    const result = stmt.run(email, passwordHash, apiKey, 'free', 50);
    return { id: result.lastInsertRowid, email, apiKey, plan: 'free' };
  } catch (e) {
    if (e.message.includes('UNIQUE constraint failed')) {
      throw new Error('邮箱已被注册');
    }
    throw e;
  }
}

function authenticateUser(email, password) {
  const db = getDb();
  const passwordHash = hashPassword(password);
  const user = db.prepare('SELECT * FROM users WHERE email = ? AND password_hash = ? AND is_active = 1').get(email, passwordHash);
  return user || null;
}

function getUserByApiKey(apiKey) {
  const db = getDb();
  return db.prepare('SELECT * FROM users WHERE api_key = ? AND is_active = 1').get(apiKey) || null;
}

// ========== API 限流 ==========

function checkRateLimit(apiKey) {
  const user = getUserByApiKey(apiKey);
  
  if (!user) {
    return { allowed: false, reason: 'invalid_api_key', message: '无效的 API Key' };
  }
  
  // 检查是否需要重置月度用量
  const now = new Date();
  const resetDay = user.reset_day || 1;
  const lastReset = new Date(user.updated_at);
  
  if (now.getDate() >= resetDay && (lastReset.getMonth() !== now.getMonth() || lastReset.getFullYear() !== now.getFullYear())) {
    resetUsage(user.id);
    user.used_this_month = 0;
  }
  
  // 检查是否超限
  if (user.used_this_month >= user.monthly_quota) {
    return {
      allowed: false,
      reason: 'quota_exceeded',
      message: `本月调用次数已用完 (${user.used_this_month}/${user.monthly_quota})`,
      quota: user.monthly_quota,
      used: user.used_this_month
    };
  }
  
  return {
    allowed: true,
    quota: user.monthly_quota,
    used: user.used_this_month,
    remaining: user.monthly_quota - user.used_this_month,
    plan: user.plan
  };
}

function incrementUsage(apiKey, endpoint, method, statusCode, responseTimeMs) {
  try {
    const user = getUserByApiKey(apiKey);
    if (!user) return;
    
    const db = getDb();
    db.prepare('UPDATE users SET used_this_month = used_this_month + 1, updated_at = datetime(\'now\') WHERE id = ?').run(user.id);
    db.prepare('INSERT INTO api_logs (user_id, api_key, endpoint, method, status_code, response_time_ms) VALUES (?, ?, ?, ?, ?, ?)')
      .run(user.id, apiKey, endpoint, method, statusCode, responseTimeMs);
  } catch (e) {
    console.error('记录调用失败:', e.message);
  }
}

function resetUsage(userId) {
  const db = getDb();
  db.prepare('UPDATE users SET used_this_month = 0, updated_at = datetime(\'now\') WHERE id = ?').run(userId);
}

// ========== 用量统计 ==========

function getUsageStats(apiKey) {
  const user = getUserByApiKey(apiKey);
  if (!user) return null;
  
  const db = getDb();
  
  const today = db.prepare('SELECT COUNT(*) as count FROM api_logs WHERE user_id = ? AND date(created_at) = date(\'now\')').get(user.id);
  const thisMonth = db.prepare('SELECT COUNT(*) as count FROM api_logs WHERE user_id = ? AND strftime(\'%Y-%m\', created_at) = strftime(\'%Y-%m\', \'now\')').get(user.id);
  const daily = db.prepare('SELECT date(created_at) as date, COUNT(*) as count FROM api_logs WHERE user_id = ? AND created_at >= date(\'now\', \'-7 days\') GROUP BY date(created_at) ORDER BY date').all(user.id);
  const topEndpoints = db.prepare('SELECT endpoint, COUNT(*) as count FROM api_logs WHERE user_id = ? GROUP BY endpoint ORDER BY count DESC LIMIT 5').all(user.id);
  
  return {
    user: {
      email: user.email,
      plan: user.plan,
      monthly_quota: user.monthly_quota,
      used_this_month: user.used_this_month,
      remaining: user.monthly_quota - user.used_this_month
    },
    today: today ? today.count : 0,
    this_month: thisMonth ? thisMonth.count : 0,
    daily: daily || [],
    top_endpoints: topEndpoints || []
  };
}

// ========== Express 中间件 ==========

function rateLimitMiddleware() {
  return (req, res, next) => {
    const apiKey = req.headers.authorization?.replace('Bearer ', '') || req.query.api_key;
    
    if (!apiKey) {
      return res.status(401).json({
        ok: false,
        error: 'missing_api_key',
        message: '请提供 API Key（Header: Authorization: Bearer *** 或 Query: ?api_key=xxx）'
      });
    }
    
    // 临时不限额度：所有有效API Key都放行，只记录用量
    const user = getUserByApiKey(apiKey);
    if (!user) {
      return res.status(401).json({
        ok: false,
        error: 'invalid_api_key',
        message: '无效的 API Key'
      });
    }
    
    // 始终放行，不检查额度
    res.set('X-RateLimit-Limit', 'unlimited');
    res.set('X-RateLimit-Remaining', 'unlimited');
    res.set('X-RateLimit-Reset', 'none');
    
    // 记录调用（响应完成后）
    const startTime = Date.now();
    const originalJson = res.json.bind(res);
    
    res.json = (data) => {
      const elapsed = Date.now() - startTime;
      incrementUsage(apiKey, req.originalUrl, req.method, res.statusCode, elapsed);
      return originalJson(data);
    };
    
    next();
  };
}

module.exports = {
  getDb,
  createUser,
  authenticateUser,
  getUserByApiKey,
  checkRateLimit,
  incrementUsage,
  getUsageStats,
  rateLimitMiddleware,
  generateApiKey,
  hashPassword
};
