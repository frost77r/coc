// clashClient.js
// 统一 Clash API 请求模块
// 支持代理模式（COC_PROXY_BASE_URL）和直连模式（COC_API_KEY）

const http = require('http');
const https = require('https');

const DIRECT_BASE_URL = 'https://api.clashofclans.com/v1';

/**
 * 编码玩家/部落标签
 * 输入 "#ABC123" 或 "ABC123" 都可以
 * 输出 encodeURIComponent 后的标签，如 "%23ABC123"
 */
function encodeTag(tag) {
  if (!tag) return '';
  tag = String(tag).trim();
  if (!tag.startsWith('#')) {
    tag = '#' + tag;
  }
  return encodeURIComponent(tag);
}

/**
 * 构建 query string
 * 忽略 undefined、null、空字符串
 * 输出以 ? 开头的 query string
 */
function buildQuery(params) {
  if (!params || typeof params !== 'object') return '';
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? '?' + parts.join('&') : '';
}

/**
 * 构建带 query 的路径
 */
function buildPath(path, query) {
  if (!query || typeof query !== 'object') return path;
  return path + buildQuery(query);
}

/**
 * 安全解析 JSON
 */
function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

/**
 * 统一 Clash API 请求
 * 优先走代理（COC_PROXY_BASE_URL），否则直连（COC_API_KEY）
 * @param {string} path - API 路径，如 /players/%23ABC123 或 /players/%23ABC123?limit=10
 * @param {object} options - { method, body }
 * @returns {Promise<{ok: boolean, data?: object, status?: number, reason?: string, message?: string}>}
 */
function clashRequest(path, options = {}) {
  const proxyBase = (process.env.COC_PROXY_BASE_URL || '').trim().replace(/\/+$/, '');

  if (proxyBase) {
    return proxyRequest(proxyBase, path, options);
  }

  return directClashRequest(path, options);
}

/**
 * 通过代理服务器请求
 * 代理返回格式本身就是 { ok, data, status, reason, message }，直接透传
 */
function proxyRequest(proxyBase, path, options = {}) {
  return new Promise((resolve) => {
    let proxyUrl;
    try {
      proxyUrl = new URL(`${proxyBase}${path}`);
    } catch (e) {
      resolve({ ok: false, message: 'COC_PROXY_BASE_URL 配置错误' });
      return;
    }

    const client = proxyUrl.protocol === 'https:' ? https : http;
    const method = options.method || 'GET';
    const bodyStr = options.body ? JSON.stringify(options.body) : '';

    const reqOptions = {
      hostname: proxyUrl.hostname,
      port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
      path: proxyUrl.pathname + proxyUrl.search,
      method,
      headers: { 'Accept': 'application/json' },
      timeout: 15000
    };

    if (bodyStr) {
      reqOptions.headers['Content-Type'] = 'application/json';
      reqOptions.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = client.request(reqOptions, (res) => {
      let rawData = '';
      res.setEncoding('utf8');

      res.on('data', (chunk) => {
        rawData += chunk;
      });

      res.on('end', () => {
        const status = res.statusCode;
        const body = safeJsonParse(rawData);

        if (!body) {
          resolve({
            ok: false,
            status,
            message: '代理返回数据解析失败'
          });
          return;
        }

        // 代理返回格式本身就是 { ok, data, status, reason, message }
        // 直接透传，不要再包一层
        if (typeof body.ok === 'boolean') {
          resolve(body);
          return;
        }

        // 兜底：非标准 JSON
        if (status >= 200 && status < 300) {
          resolve({ ok: true, data: body });
          return;
        }

        resolve({
          ok: false,
          status,
          reason: body.reason || '',
          message: body.message || `代理请求失败 (${status})`
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, message: '代理请求超时，请稍后重试' });
    });

    req.on('error', (err) => {
      console.error('代理请求异常:', err);
      resolve({ ok: false, message: '代理请求失败，请稍后重试' });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }

    req.end();
  });
}

/**
 * 直连 Clash API（兜底）
 */
function directClashRequest(path, options = {}) {
  return new Promise((resolve) => {
    const apiKey = (process.env.COC_API_KEY || '').trim();

    if (!apiKey) {
      resolve({ ok: false, message: '后端未配置 COC_PROXY_BASE_URL 环境变量' });
      return;
    }

    const url = new URL(`${DIRECT_BASE_URL}${path}`);
    const method = options.method || 'GET';
    const bodyStr = options.body ? JSON.stringify(options.body) : '';

    const reqOptions = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'application/json'
      },
      timeout: 15000
    };

    if (bodyStr) {
      reqOptions.headers['Content-Type'] = 'application/json';
      reqOptions.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = https.request(reqOptions, (res) => {
      let rawData = '';
      res.setEncoding('utf8');

      res.on('data', (chunk) => {
        rawData += chunk;
      });

      res.on('end', () => {
        const status = res.statusCode;

        if (status === 200) {
          const data = safeJsonParse(rawData);
          if (data) {
            resolve({ ok: true, data });
          } else {
            resolve({ ok: false, message: 'API 返回数据解析失败' });
          }
          return;
        }

        const body = safeJsonParse(rawData) || {};
        const reason = body.reason || '';
        const message = body.message || '';

        if (status === 403) {
          if (
            reason === 'accessDenied.invalidIp' ||
            reason === 'invalidIp' ||
            message.includes('invalidIp')
          ) {
            resolve({
              ok: false,
              status: 403,
              reason: 'invalidIp',
              message: 'Clash API Key 绑定 IP 不一致'
            });
            return;
          }

          if (
            reason === 'accessDenied' ||
            reason === 'invalidAuthorization' ||
            message.includes('authorization')
          ) {
            resolve({
              ok: false,
              status: 403,
              reason: 'invalidAuthorization',
              message: 'Clash API Key 无效'
            });
            return;
          }

          resolve({
            ok: false,
            status: 403,
            reason,
            message: message || '访问被拒绝'
          });
          return;
        }

        if (status === 404) {
          resolve({
            ok: false,
            status: 404,
            reason,
            message: '标签不存在或格式错误'
          });
          return;
        }

        resolve({
          ok: false,
          status,
          reason,
          message: message || `请求失败 (${status})`
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, message: '请求超时，请稍后重试' });
    });

    req.on('error', (err) => {
      console.error('Clash API 请求异常:', err);
      resolve({ ok: false, message: '网络请求失败，请稍后重试' });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }

    req.end();
  });
}

module.exports = { encodeTag, buildQuery, buildPath, clashRequest };
