'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
/**
 * 路由分发（盘点结论的扁平协议）：
 *   POST /api/:name       body: { action, ...字段 }（兼容 { data: {action,...} }）
 *   POST /api/auth/login  body: { code } → { ok:true, token, expiresIn }
 *   GET  /health
 * 返回与原云函数一致：{ok,...}；错误 {ok:false,message} + 对应 HTTP 状态。
 * 鉴权：Authorization: Bearer <自发 token>，解出 openid 注入 ctx。
 */
const { handlers, isAnonymous } = require('./handlers');
const { resolveDownload } = require('./handlers/cwlReportService');
const auth = require('./auth');
const config = require('./config');
const ICON_ROOT = path.resolve(__dirname, '../public/icons');
const POSTER_BG_ROOT = path.resolve(__dirname, '../public/poster-bg');
const NEWS_ROOT = path.resolve(__dirname, '../public/news');
const ICON_TYPES = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
const POSTER_BG_TYPES = { '.png': 'image/png', '.webp': 'image/webp' };
const NEWS_TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const SOFT_BUSINESS_REASONS = new Set(['notFound', 'accessDenied', 'notInWar', 'noDefaultPlayer']);
const HARD_AUTH_REASONS = new Set(['invalidIp', 'invalidAuthorization']);

const realRootCache = new Map();
async function getRealRoot(root) {
  if (realRootCache.has(root)) return realRootCache.get(root);
  try {
    const resolved = await fs.promises.realpath(root);
    realRootCache.set(root, resolved);
    return resolved;
  } catch {
    return root;
  }
}

async function serveStaticImage(req, res, pathname, routePrefix, root, types, label, maxAge) {
  let relative;
  try { relative = decodeURIComponent(pathname.slice(routePrefix.length)); }
  catch { return send(res, 400, { ok: false, message: `非法${label}路径` }); }
  if (!relative || relative.includes('\0')) return send(res, 400, { ok: false, message: `非法${label}路径` });
  const file = path.resolve(root, ...relative.split('/'));
  if (!file.startsWith(root + path.sep)) return send(res, 400, { ok: false, message: `非法${label}路径` });
  const ext = path.extname(file).toLowerCase();
  if (!types[ext]) return send(res, 404, { ok: false, message: `${label}不存在` });
  let stat;
  try { stat = await fs.promises.stat(file); } catch { return send(res, 404, { ok: false, message: `${label}不存在` }); }
  if (!stat.isFile()) return send(res, 404, { ok: false, message: `${label}不存在` });
  const [realFile, realRoot] = await Promise.all([
    fs.promises.realpath(file).catch(() => ''),
    getRealRoot(root)
  ]);
  if (!realFile || !realFile.startsWith(realRoot + path.sep)) return send(res, 400, { ok: false, message: `非法${label}路径` });

  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const headers = {
    'Content-Type': types[ext],
    'Cache-Control': `public, max-age=${maxAge}`,
    'ETag': etag,
    'Last-Modified': stat.mtime.toUTCString(),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(file);
  stream.on('error', () => { if (!res.writableEnded) res.destroy(); });
  stream.pipe(res);
}

function serveIcon(req, res, pathname) {
  return serveStaticImage(req, res, pathname, '/icons/', ICON_ROOT, ICON_TYPES, '图标', 86400);
}

function servePosterBg(req, res, pathname) {
  return serveStaticImage(req, res, pathname, '/poster-bg/', POSTER_BG_ROOT, POSTER_BG_TYPES, '海报背景', 86400);
}

function serveNewsImage(req, res, pathname) {
  return serveStaticImage(req, res, pathname, '/news/', NEWS_ROOT, NEWS_TYPES, '资讯图片', 86400);
}

function getClientIp(req) {
  const remote = req.socket.remoteAddress || 'unknown';
  if (remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1') {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    const xri = req.headers['x-real-ip'];
    if (typeof xri === 'string' && xri.trim()) {
      return xri.trim();
    }
  }
  return remote;
}

const buckets = new Map(); // ip -> {count, resetAt}
function rateLimited(ip) {
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || b.resetAt < now) {
    if (buckets.size >= 10000) {
      for (const [key, entry] of buckets) if (entry.resetAt < now) buckets.delete(key);
      while (buckets.size >= 10000) buckets.delete(buckets.keys().next().value);
    }
    b = { count: 0, resetAt: now + 60000 };
  } else {
    buckets.delete(ip);
  }
  buckets.set(ip, b);
  return ++b.count > config.rateLimitPerMinute;
}

function send(res, status, obj, req) {
  const raw = Buffer.from(JSON.stringify(obj), 'utf8');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cache-Control': 'no-store',
  };
  const acceptEnc = req && req.headers && String(req.headers['accept-encoding'] || '');
  if (raw.length >= 1024 && /\bgzip\b/i.test(acceptEnc)) {
    zlib.gzip(raw, { level: 6 }, (err, compressed) => {
      if (err || !compressed) {
        headers['Content-Length'] = raw.length;
        res.writeHead(status, headers);
        res.end(raw);
        return;
      }
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
      headers['Content-Length'] = compressed.length;
      res.writeHead(status, headers);
      res.end(compressed);
    });
    return;
  }
  headers['Content-Length'] = raw.length;
  res.writeHead(status, headers);
  res.end(raw);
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
    const isReadMethod = req.method === 'GET' || req.method === 'HEAD';
    if (isReadMethod && url.pathname.startsWith('/icons/')) {
      return await serveIcon(req, res, url.pathname);
    }
    if (isReadMethod && url.pathname.startsWith('/poster-bg/')) {
      return await servePosterBg(req, res, url.pathname);
    }
    if (isReadMethod && url.pathname.startsWith('/news/')) {
      return await serveNewsImage(req, res, url.pathname);
    }
    if (req.method === 'GET' && url.pathname === '/health') {
      return send(res, 200, { ok: true, service: 'coc-api', ts: Date.now() });
    }
    if (req.method === 'GET' && url.pathname === '/api/cwlReportService/download') {
      const file = resolveDownload(url.searchParams.get('file') || '', url.searchParams.get('expires') || '', url.searchParams.get('token') || '');
      if (!file) return send(res, 404, { ok: false, message: '下载链接无效或已过期' });
      const stat = fs.statSync(file);
      res.writeHead(200, {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${path.basename(file)}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      return fs.createReadStream(file).pipe(res);
    }
    if (rateLimited(getClientIp(req))) {
      return send(res, 429, { ok: false, message: '请求过于频繁' });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readJson(req);
      const result = await auth.login(body.code);
      return send(res, 200, { ok: true, ...result });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/dev-login') {
      const body = await readJson(req);
      const result = auth.devLogin(body.openid);
      return send(res, 200, { ok: true, ...result });
    }
    const m = url.pathname.match(/^\/api\/([A-Za-z]+)$/);
    if (req.method === 'POST' && m) {
      if (!handlers[m[1]]) return send(res, 404, { ok: false, message: `未知服务: ${m[1]}` });
      const body = await readJson(req);
      const data = body && body.data && typeof body.data === 'object' && !body.action ? body.data : (body || {});
      const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const payload = auth.verifyToken(token);
      if (!payload && !isAnonymous(m[1], data.action)) {
        return send(res, 401, { ok: false, message: '未登录或登录已过期' });
      }
      const result = await handlers[m[1]]({
        action: data.action,
        data,
        openid: payload && payload.openid,
      });
      // 正常业务态无数据（如非联赛期 notFound、私密战绩 accessDenied、未绑定默认账号等）返回 HTTP 200，消除小程序控制台非异常 400 红字
      const isHardAuthError = !!(result && HARD_AUTH_REASONS.has(result.reason));
      const isSoftBusinessEmpty = !!(
        result &&
        result.ok === false &&
        !isHardAuthError &&
        (
          result.softFail === true ||
          SOFT_BUSINESS_REASONS.has(result.reason) ||
          (m[1] === 'cocApiService' && (result.status === 404 || result.status === 403))
        )
      );
      const status = result && result.retryable
        ? 409
        : (result && result.ok === false && !isSoftBusinessEmpty ? 400 : 200);
      return send(res, status, result, req);
    }
    return send(res, 404, { ok: false, message: 'not found' });
  } catch (err) {
    return send(res, err.status || 500, { ok: false, message: err.message || '服务异常，请稍后重试' });
  }
}

module.exports = { route };
