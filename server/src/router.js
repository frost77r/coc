'use strict';
/**
 * 路由分发（盘点结论的扁平协议）：
 *   POST /api/:name       body: { action, ...字段 }（兼容 { data: {action,...} }）
 *   POST /api/auth/login  body: { code } → { ok:true, token, expiresIn }
 *   GET  /health
 * 返回与原云函数一致：{ok,...}；错误 {ok:false,message} + 对应 HTTP 状态。
 * 鉴权：Authorization: Bearer <自发 token>，解出 openid 注入 ctx。
 */
const { handlers } = require('./handlers');
const auth = require('./auth');
const config = require('./config');

const buckets = new Map(); // ip -> {count, resetAt}
function rateLimited(ip) {
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || b.resetAt < now) { b = { count: 0, resetAt: now + 60000 }; buckets.set(ip, b); }
  if (buckets.size > 10000) buckets.clear();
  return ++b.count > config.rateLimitPerMinute;
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1024 * 1024) throw Object.assign(new Error('请求体过大'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('请求体不是合法 JSON'), { status: 400 });
  }
}

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, { ok: true, service: 'coc-api', ts: Date.now() });
    }
    if (rateLimited(req.socket.remoteAddress || 'unknown')) {
      return send(res, 429, { ok: false, message: '请求过于频繁' });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readJson(req);
      const result = await auth.login(body.code);
      return send(res, 200, { ok: true, ...result });
    }
    const m = url.pathname.match(/^\/api\/([A-Za-z]+)$/);
    if (req.method === 'POST' && m) {
      if (!handlers[m[1]]) return send(res, 404, { ok: false, message: `未知服务: ${m[1]}` });
      const body = await readJson(req);
      const data = body && body.data && typeof body.data === 'object' && !body.action ? body.data : (body || {});
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const payload = auth.verifyToken(token);
      const result = await handlers[m[1]]({
        action: data.action,
        data,
        openid: payload && payload.openid,
      });
      return send(res, 200, result);
    }
    return send(res, 404, { ok: false, message: 'not found' });
  } catch (err) {
    return send(res, err.status || 500, { ok: false, message: err.message || '服务异常，请稍后重试' });
  }
}

module.exports = { route };
