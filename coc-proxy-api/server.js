#!/usr/bin/env node
/**
 * COC API 代理服务 - Express 服务器
 * 端口: 3001
 */

const express = require('express');
const cors = require('cors');
const https = require('https');
// 禁用代理，避免出口IP变化导致COC API拒绝
delete process.env.http_proxy;
delete process.env.https_proxy;
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
const path = require('path');

const auth = require('./lib/auth');

const app = express();
const PORT = process.env.PORT || 3001;

// COC API 配置 - 从 .apikey 文件读取（launcher.js 写入）
const fs = require('fs');
const KEY_FILE = path.join(__dirname, '.apikey');
let COC_API_TOKEN = '';
try { COC_API_TOKEN = fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch(e) {}

// ========== COC API 请求速率限制 (Rate Limiting) ==========
// 保护官方 API 令牌不被封禁，控制在 30-40 次/秒以内
const outgoingRateLimiter = {
  queue: [],
  processing: false,
  timestamps: [],
  MAX_RPS: 30, // 每秒最大请求数

  async acquire() {
    return new Promise(resolve => {
      this.queue.push(resolve);
      this.processQueue();
    });
  },

  async processQueue() {
    if (this.processing) return;
    this.processing = true;

    while (this.queue.length > 0) {
      const now = Date.now();
      // 清理超过 1 秒的时间戳
      while (this.timestamps.length > 0 && this.timestamps[0] <= now - 1000) {
        this.timestamps.shift();
      }

      if (this.timestamps.length < this.MAX_RPS) {
        this.timestamps.push(Date.now());
        const resolve = this.queue.shift();
        resolve();
      } else {
        // 如果超限，等待最老的请求超过 1 秒
        const oldest = this.timestamps[0];
        const waitTime = 1000 - (now - oldest);
        await new Promise(r => setTimeout(r, waitTime + 5));
      }
    }
    
    this.processing = false;
  }
};

// 简单内存缓存
const cache = new Map();
// 默认缓存时间现在改为动态获取，或者根据端点决定

// ========== 中间件 ==========
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`${new Date().toISOString()} ${req.method} ${req.path} ${res.statusCode} ${ms}ms`);
  });
  next();
});

// ========== 健康检查 ==========
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'coc-proxy-api', version: '1.0.0', uptime: process.uptime() });
});

// ========== 用户认证 ==========

app.post('/api/auth/register', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ ok: false, error: 'missing_fields', message: '邮箱和密码必填' });
    if (password.length < 6) return res.status(400).json({ ok: false, error: 'weak_password', message: '密码至少6位' });
    const user = auth.createUser(email, password);
    res.json({ ok: true, message: '注册成功', user: { email: user.email, api_key: user.apiKey, plan: user.plan } });
  } catch (e) {
    if (e.message === '邮箱已被注册') return res.status(409).json({ ok: false, error: 'email_exists', message: e.message });
    console.error('注册失败:', e);
    res.status(500).json({ ok: false, error: 'server_error', message: '服务器错误' });
  }
});

app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ ok: false, error: 'missing_fields', message: '邮箱和密码必填' });
    const user = auth.authenticateUser(email, password);
    if (!user) return res.status(401).json({ ok: false, error: 'invalid_credentials', message: '邮箱或密码错误' });
    res.json({ ok: true, user: { email: user.email, api_key: user.api_key, plan: user.plan, monthly_quota: user.monthly_quota, used_this_month: user.used_this_month } });
  } catch (e) {
    console.error('登录失败:', e);
    res.status(500).json({ ok: false, error: 'server_error', message: '服务器错误' });
  }
});

// ========== 用量查询 ==========
app.get('/api/usage', (req, res) => {
  try {
    const apiKey = req.headers.authorization?.replace('Bearer ', '') || req.query.api_key;
    if (!apiKey) return res.status(401).json({ ok: false, error: 'missing_api_key', message: '请提供 API Key' });
    const stats = auth.getUsageStats(apiKey);
    if (!stats) return res.status(404).json({ ok: false, error: 'invalid_api_key', message: '无效的 API Key' });
    res.json({ ok: true, ...stats });
  } catch (e) {
    console.error('用量查询失败:', e);
    res.status(500).json({ ok: false, error: 'server_error', message: '服务器错误' });
  }
});

// ========== 套餐信息 ==========
app.get('/api/plans', (req, res) => {
  res.json({
    ok: true,
    plans: [
      { name: 'free', display_name: '免费试用', monthly_quota: 50, price: 0, description: '每月50次免费调用' },
      { name: 'basic', display_name: '基础版', monthly_quota: 1000, price: 10, description: '每月1000次调用，¥10/月' },
      { name: 'pro', display_name: '专业版', monthly_quota: 5000, price: 30, description: '每月5000次调用，¥30/月' },
      { name: 'enterprise', display_name: '企业版', monthly_quota: 30000, price: 100, description: '每月30000次调用，¥100/月' }
    ]
  });
});

// ========== 创建支付订单 ==========
app.post('/api/payment/create', (req, res) => {
  try {
    const { api_key, plan_name } = req.body;
    if (!api_key || !plan_name) return res.status(400).json({ ok: false, error: 'missing_fields', message: 'API Key 和套餐名必填' });
    
    const user = auth.getUserByApiKey(api_key);
    if (!user) return res.status(404).json({ ok: false, error: 'invalid_api_key', message: '无效的 API Key' });
    
    const planPrices = { basic: 1000, pro: 3000, enterprise: 10000 };
    const amount = planPrices[plan_name];
    if (!amount) return res.status(400).json({ ok: false, error: 'invalid_plan', message: '无效的套餐' });
    
    const orderId = 'COC' + Date.now() + Math.random().toString(36).substr(2, 6).toUpperCase();
    
    res.json({
      ok: true,
      order: {
        id: orderId,
        plan: plan_name,
        amount_cents: amount,
        amount_display: `¥${(amount / 100).toFixed(2)}`,
        status: 'pending',
        payment_method: 'wechat_pay',
        payment_note: `支付时请备注订单号: ${orderId}`,
        qrcode_url: '/static/wechat-qrcode.jpg'
      }
    });
  } catch (e) {
    console.error('创建订单失败:', e);
    res.status(500).json({ ok: false, error: 'server_error', message: '服务器错误' });
  }
});

// ========== 管理员确认支付 ==========
app.post('/api/payment/confirm', (req, res) => {
  try {
    const { admin_key, api_key, plan_name } = req.body;
    if (admin_key !== (process.env.ADMIN_KEY || 'coc_admin_2026')) {
      return res.status(403).json({ ok: false, error: 'unauthorized', message: '无权操作' });
    }
    
    const user = auth.getUserByApiKey(api_key);
    if (!user) return res.status(404).json({ ok: false, error: 'invalid_api_key', message: '无效的 API Key' });
    
    const planQuotas = { basic: 1000, pro: 5000, enterprise: 30000 };
    const quota = planQuotas[plan_name] || 50;
    
    const db = auth.getDb();
    db.prepare('UPDATE users SET plan = ?, monthly_quota = ?, used_this_month = 0, updated_at = datetime(\'now\') WHERE id = ?')
      .run(plan_name, quota, user.id);
    
    res.json({ ok: true, message: `已升级用户 ${user.email} 到 ${plan_name} 套餐` });
  } catch (e) {
    console.error('确认支付失败:', e);
    res.status(500).json({ ok: false, error: 'server_error', message: '服务器错误' });
  }
});

// ========== COC API 代理（核心功能） ==========
const rateLimiter = auth.rateLimitMiddleware();

// 原生 https 请求（不走代理，跟 coc-proxy 一致）
async function cocRequest(urlPath, method, body) {
  await outgoingRateLimiter.acquire(); // 在发起请求前，获取令牌以控制速率

  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const isPost = method === 'POST';
    const postData = isPost ? JSON.stringify(body) : null;
    const req = https.request({
      hostname: 'api.clashofclans.com',
      port: 443,
      path: '/v1' + urlPath,
      method: method,
      headers: {
        'Authorization': `Bearer ${COC_API_TOKEN}`,
        'Accept': 'application/json',
        ...(isPost ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) } : {})
      },
      timeout: 15000
    }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', c => raw += c);
      res.on('end', () => {
        const elapsed = Date.now() - startTime;
        try {
          const data = JSON.parse(raw);
          resolve({ status: res.statusCode, data, elapsed, headers: res.headers });
        } catch (e) {
          resolve({ status: res.statusCode, raw, elapsed, headers: res.headers });
        }
      });
    });
    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

// 获取动态缓存时间的辅助函数
function getCacheTtl(urlPath, headers) {
  // 1. 优先使用响应头中的 cache-control: max-age
  if (headers && headers['cache-control']) {
    const match = headers['cache-control'].match(/max-age=(\d+)/);
    if (match && match[1]) {
      return parseInt(match[1], 10) * 1000;
    }
  }
  
  // 2. 退回使用默认规则
  if (urlPath.includes('/currentwar')) return 120 * 1000;
  if (urlPath.startsWith('/clanwarleagues/')) return 600 * 1000;
  if (urlPath.startsWith('/clans/')) return 120 * 1000;
  if (urlPath.startsWith('/players/')) return 60 * 1000;
  
  return 60 * 1000; // 默认1分钟
}

app.get('/api/proxy/*', rateLimiter, async (req, res) => {
  try {
    const endpoint = req.params[0];
    const qs = new URLSearchParams(req.query).toString();
    const urlPath = '/' + endpoint + (qs ? '?' + qs : '');
    
    // 缓存检查
    const cacheKey = urlPath;
    const cached = cache.get(cacheKey);
    const now = Date.now();
    if (cached && now < cached.expires) {
      res.set('X-Cache', 'HIT');
      res.set('Cache-Control', `max-age=${Math.floor((cached.expires - now) / 1000)}`);
      return res.json(cached.data);
    }
    
    const result = await cocRequest(urlPath, 'GET');
    
    if (result.status >= 400) {
      return res.status(result.status).json({
        ok: false, error: 'coc_api_error',
        status: result.status,
        message: result.data?.message || result.data?.reason || '请求失败'
      });
    }
    
    const ttl = getCacheTtl(urlPath, result.headers);
    cache.set(cacheKey, { data: result.data, expires: Date.now() + ttl });
    
    res.set('X-Cache', 'MISS');
    res.set('Cache-Control', `max-age=${Math.floor(ttl / 1000)}`);
    res.set('X-Response-Time', `${result.elapsed}ms`);
    res.json(result.data);
  } catch (e) {
    console.error('代理请求失败:', e.message);
    res.status(502).json({ ok: false, error: 'proxy_error', message: 'COC API 请求失败' });
  }
});

app.post('/api/proxy/*', rateLimiter, async (req, res) => {
  try {
    const endpoint = req.params[0];
    const urlPath = '/' + endpoint;
    const result = await cocRequest(urlPath, 'POST', req.body);
    
    if (result.status >= 400) {
      return res.status(result.status).json({
        ok: false, error: 'coc_api_error',
        status: result.status,
        message: result.data?.message || result.data?.reason || '请求失败'
      });
    }
    res.json(result.data);
  } catch (e) {
    console.error('代理请求失败:', e.message);
    res.status(502).json({ ok: false, error: 'proxy_error', message: 'COC API 请求失败' });
  }
});

// ========== API 端点列表 ==========
app.get('/api/endpoints', (req, res) => {
  res.json({
    ok: true,
    base_url: '/api/proxy',
    endpoints: [
      { path: '/players/{playerTag}', method: 'GET', desc: '查询玩家信息', params: 'playerTag: 玩家标签（如 #ABC123）' },
      { path: '/players/{playerTag}/verifytoken', method: 'POST', desc: '验证玩家API Token', params: 'body: { "token": "玩家token" }' },
      { path: '/players/{playerTag}/upcomingchests', method: 'GET', desc: '查询玩家宝箱循环' },
      { path: '/clans/{clanTag}', method: 'GET', desc: '查询部落信息' },
      { path: '/clans/{clanTag}/members', method: 'GET', desc: '查询部落成员列表' },
      { path: '/clans/{clanTag}/currentwar', method: 'GET', desc: '查询部落当前战争' },
      { path: '/clans/{clanTag}/warlog', method: 'GET', desc: '查询部落战争历史' },
      { path: '/clans/{clanTag}/capitalraidseasons', method: 'GET', desc: '查询都城突袭赛季' },
      { path: '/clans/{clanTag}/currentwar/leaguegroup', method: 'GET', desc: '查询CWL联赛组成员' },
      { path: '/clanwarleagues/wars/{warTag}', method: 'GET', desc: '查询CWL战争详情' },
      { path: '/locations', method: 'GET', desc: '查询所有地区' },
      { path: '/locations/{id}/rankings/clans', method: 'GET', desc: '地区部落排行榜' },
      { path: '/locations/{id}/rankings/players', method: 'GET', desc: '地区玩家排行榜' },
      { path: '/locations/{id}/rankings/clans-builder-base', method: 'GET', desc: '地区建筑大师排行榜' },
      { path: '/locations/{id}/rankings/players-builder-base', method: 'GET', desc: '地区建筑大师玩家排行榜' },
      { path: '/leagues', method: 'GET', desc: '查询所有联赛' },
      { path: '/leagues/{leagueId}/seasons', method: 'GET', desc: '查询联赛赛季' },
      { path: '/leagues/{leagueId}/seasons/{seasonId}', method: 'GET', desc: '查询赛季排名' },
      { path: '/goldpass/seasons/current', method: 'GET', desc: '查询当前金票赛季' },
      { path: '/labels/clans', method: 'GET', desc: '查询部落标签' },
      { path: '/labels/players', method: 'GET', desc: '查询玩家标签' }
    ]
  });
});

// ========== 静态文件 + 首页 ==========
app.use('/static', express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ========== 启动 ==========
app.listen(PORT, '0.0.0.0', () => {
  console.log(`COC API 代理服务已启动: http://0.0.0.0:${PORT}`);
  console.log(`健康检查: http://localhost:${PORT}/api/health`);
});
