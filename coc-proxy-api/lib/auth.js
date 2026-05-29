/**
 * API 代理服务 - 核心模块
 * 用户管理、API 限流、用量统计
 */

const sqlite3 = require('sqlite3').verbose();
const crypto = require('crypto');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data', 'api-proxy.db');

let db = null;

// ========== 数据库初始化 ==========

function getDb() {
  if (db) return db;
  
  const fs = require('fs');
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  db = new sqlite3.Database(DB_PATH);
  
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
      created_at TEXT DEFAULT (datetime('now'))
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
      ('free', '免费试用', 50, 0, '每天50次免费调用'),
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

async function createUser(email, password) {
  const db = getDb();
  const passwordHash = hashPassword(password);
  const apiKey = generateApiKey();
  
  return new Promise((resolve, reject) => {
    db.run(
      'INSERT INTO users (email, password_hash, api_key, plan, monthly_quota) VALUES (?, ?, ?, ?, ?)',
      [email, passwordHash, apiKey, 'free', 50],
      function(err) {
        if (err) {
          if (err.message.includes('UNIQUE constraint failed')) {
            reject(new Error('邮箱已被注册'));
          } else {
            reject(err);
          }
        } else {
          resolve({ id: this.lastID, email, apiKey, plan: 'free' });
        }
      }
    );
  });
}

async function authenticateUser(email, password) {
  const db = getDb();
  const passwordHash = hashPassword(password);
  
  return new Promise((resolve, reject) => {
    db.get(
      'SELECT * FROM users WHERE email = ? AND password_hash = ? AND is_active = 1',
      [email, passwordHash],
      (err, row) => {
        if (err) reject(err);
        else if (!row) resolve(null);
        else resolve(row);
      }
    );
  });
}

async function getUserByApiKey(apiKey) {
  const db = getDb();
  
  return new Promise((resolve, reject) => {
    db.get(
      'SELECT * FROM users WHERE api_key = ? AND is_active = 1',
      [apiKey],
      (err, row) => {
        if (err) reject(err);
        else resolve(row);
      }
    );
  });
}

// ========== API 限流 ==========

async function checkRateLimit(apiKey) {
  const db = getDb();
  const user = await getUserByApiKey(apiKey);
  
  if (!user) {
    return { allowed: false, reason: 'invalid_api_key', message: '无效的 API Key' };
  }
  
  // 检查是否需要重置月度用量
  const now = new Date();
  const resetDay = user.reset_day || 1;
  const lastReset = new Date(user.updated_at);
  
  if (now.getDate() >= resetDay && lastReset.getMonth() !== now.getMonth()) {
    await resetUsage(user.id);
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

async function incrementUsage(apiKey, endpoint, method, statusCode, responseTimeMs) {
  const db = getDb();
  const user = await getUserByApiKey(apiKey);
  if (!user) return;
  
  return new Promise((resolve, reject) => {
    db.run(
      'UPDATE users SET used_this_month = used_this_month + 1, updated_at = datetime(\'now\') WHERE id = ?',
      [user.id],
      (err) => {
        if (err) { reject(err); return; }
        
        // 记录调用日志
        db.run(
          'INSERT INTO api_logs (user_id, api_key, endpoint, method, status_code, response_time_ms) VALUES (?, ?, ?, ?, ?, ?)',
          [user.id, apiKey, endpoint, method, statusCode, responseTimeMs],
          (logErr) => {
            if (logErr) reject(logErr);
            else resolve();
          }
        );
      }
    );
  });
}

async function resetUsage(userId) {
  const db = getDb();
  return new Promise((resolve, reject) => {
    db.run(
      'UPDATE users SET used_this_month = 0, updated_at = datetime(\'now\') WHERE id = ?',
      [userId],
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
}

// ========== 用量统计 ==========

async function getUsageStats(apiKey) {
  const db = getDb();
  const user = await getUserByApiKey(apiKey);
  if (!user) return null;
  
  return new Promise((resolve, reject) => {
    // 获取今日调用次数
    db.get(
      'SELECT COUNT(*) as count FROM api_logs WHERE user_id = ? AND date(created_at) = date(\'now\')',
      [user.id],
      (err, todayRow) => {
        if (err) { reject(err); return; }
        
        // 获取本月调用次数
        db.get(
          'SELECT COUNT(*) as count FROM api_logs WHERE user_id ? AND strftime(\'%Y-%m\', created_at) = strftime(\'%Y-%m\', \'now\')',
          [user.id],
          (err2, monthRow) => {
            if (err2) { reject(err2); return; }
            
            // 获取最近 7 天每日调用量
            db.all(
              'SELECT date(created_at) as date, COUNT(*) as count FROM api_logs WHERE user_id = ? AND created_at >= date(\'now\', \'-7 days\') GROUP BY date(created_at) ORDER BY date',
              [user.id],
              (err3, dailyRows) => {
                if (err3) { reject(err3); return; }
                
                // 获取调用最多的端点
                db.all(
                  'SELECT endpoint, COUNT(*) as count FROM api_logs WHERE user_id = ? GROUP BY endpoint ORDER BY count DESC LIMIT 5',
                  [user.id],
                  (err4, topEndpoints) => {
                    if (err4) { reject(err4); return; }
                    
                    resolve({
                      user: {
                        email: user.email,
                        plan: user.plan,
                        monthly_quota: user.monthly_quota,
                        used_this_month: user.used_this_month,
                        remaining: user.monthly_quota - user.used_this_month
                      },
                      today: todayRow ? todayRow.count : 0,
                      this_month: monthRow ? monthRow.count : 0,
                      daily: dailyRows || [],
                      top_endpoints: topEndpoints || []
                    });
                  }
                );
              }
            );
          }
        );
      }
    );
  });
}

// ========== Express 中间件 ==========

function rateLimitMiddleware() {
  return async (req, res, next) => {
    const apiKey = req.headers.authorization?.replace('Bearer ', '') || req.query.api_key;
    
    if (!apiKey) {
      return res.status(401).json({
        ok: false,
        error: 'missing_api_key',
        message: '请提供 API Key（Header: Authorization: Bearer xxx 或 Query: ?api_key=xxx）'
      });
    }
    
    const check = await checkRateLimit(apiKey);
    
    // 设置响应头
    res.set('X-RateLimit-Limit', check.quota || 0);
    res.set('X-RateLimit-Remaining', check.remaining || 0);
    res.set('X-RateLimit-Reset', 'next_month');
    
    if (!check.allowed) {
      return res.status(429).json({
        ok: false,
        error: check.reason,
        message: check.message
      });
    }
    
    // 记录调用（在响应完成后）
    const startTime = Date.now();
    const originalJson = res.json.bind(res);
    
    res.json = async (data) => {
      const elapsed = Date.now() - startTime;
      try {
        await incrementUsage(
          apiKey,
          req.originalUrl,
          req.method,
          res.statusCode,
          elapsed
        );
      } catch (e) {
        console.error('记录调用失败:', e.message);
      }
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
