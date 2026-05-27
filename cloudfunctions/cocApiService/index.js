// cocApiService 云函数
// 统一代理 Clash of Clans API
// 支持两种模式：
// 1. 代理模式：配置 COC_PROXY_BASE_URL 后，通过轻量服务器代理访问 Clash API
// 2. 直连模式：未配置 COC_PROXY_BASE_URL 时，使用 COC_API_KEY 直连 Clash API

const cloud = require('wx-server-sdk');
const http = require('http');
const https = require('https');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const BASE_URL = 'https://api.clashofclans.com/v1';

/**
 * 编码玩家/部落标签
 * 用户输入 #ABC123 或 ABC123 都支持
 * 发送给 API 时 # 应变为 %23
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
 * 安全解析 JSON
 */
function safeJsonParse(rawData) {
  try {
    return JSON.parse(rawData);
  } catch (e) {
    return null;
  }
}

/**
 * 通过轻量服务器代理请求 Clash API
 * 代理服务返回格式本身就是：
 * { ok, data, status, reason, message }
 * 所以这里要直接透传，不要再包一层 data。
 */
function proxyRequest(path, options = {}) {
  return new Promise((resolve) => {
    const proxyBase = (process.env.COC_PROXY_BASE_URL || '').trim().replace(/\/+$/, '');

    if (!proxyBase) {
      resolve({ ok: false, message: '后端未配置 COC_PROXY_BASE_URL 环境变量' });
      return;
    }

    let proxyUrl;
    try {
      proxyUrl = new URL(`${proxyBase}${path}`);
    } catch (e) {
      resolve({ ok: false, message: 'COC_PROXY_BASE_URL 配置错误' });
      return;
    }

    const method = options.method || 'GET';
    const client = proxyUrl.protocol === 'https:' ? https : http;

    const bodyStr = options.body ? JSON.stringify(options.body) : '';

    const reqOptions = {
      hostname: proxyUrl.hostname,
      port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
      path: proxyUrl.pathname + proxyUrl.search,
      method,
      headers: {
        'Accept': 'application/json'
      },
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
            message: '代理返回数据解析失败',
            raw: rawData
          });
          return;
        }

        // 代理正常情况下即使 Clash API 返回 403/404，也会以 JSON 返回：
        // { ok: false, status, reason, message }
        // 所以只要解析成功，就优先直接透传代理返回值。
        if (typeof body.ok === 'boolean') {
          resolve(body);
          return;
        }

        // 兜底：如果代理返回了非标准 JSON
        if (status >= 200 && status < 300) {
          resolve({ ok: true, data: body });
          return;
        }

        resolve({
          ok: false,
          status,
          reason: body.reason || '',
          message: body.message || `代理请求失败 (${status})`,
          raw: body
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, message: '代理请求超时，请稍后重试' });
    });

    req.on('error', (err) => {
      console.error('代理请求异常:', err);
      resolve({
        ok: false,
        message: '代理请求失败，请稍后重试',
        error: err.message
      });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }

    req.end();
  });
}

/**
 * 直连 Clash API
 */
function directClashApiRequest(path, options = {}) {
  return new Promise((resolve) => {
    const apiKey = (process.env.COC_API_KEY || '').trim();

    if (!apiKey) {
      resolve({ ok: false, message: '后端未配置 COC_API_KEY 环境变量' });
      return;
    }

    const url = new URL(`${BASE_URL}${path}`);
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
            resolve({ ok: false, message: 'API 返回数据解析失败', raw: rawData });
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
              message: 'Clash API Key 绑定 IP 与当前云函数出口 IP 不一致，请检查 Clash API 后台 Allowed IP。'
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
              message: 'Clash API Key 无效：请确认填入的是 Clash of Clans Developer 官网生成的完整 API Key。'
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
          message: message || `请求失败 (${status})`,
          raw: body
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, message: '请求超时，请稍后重试' });
    });

    req.on('error', (err) => {
      console.error('Clash API 请求异常:', err);
      resolve({
        ok: false,
        message: '网络请求失败，请稍后重试',
        error: err.message
      });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }

    req.end();
  });
}

/**
 * 统一请求入口
 * 有 COC_PROXY_BASE_URL 就走代理；
 * 没有 COC_PROXY_BASE_URL 才走直连。
 */
function clashApiRequest(path, options = {}) {
  const proxyBase = (process.env.COC_PROXY_BASE_URL || '').trim();

  if (proxyBase) {
    return proxyRequest(path, options);
  }

  return directClashApiRequest(path, options);
}

exports.main = async (event, context) => {
  const { action, tag, token } = event || {};

  try {
    switch (action) {
      case 'getPlayer': {
        if (!tag) return { ok: false, message: '缺少玩家标签' };
        const encoded = encodeTag(tag);
        return await clashApiRequest(`/players/${encoded}`);
      }

      case 'getClan': {
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const encoded = encodeTag(tag);
        return await clashApiRequest(`/clans/${encoded}`);
      }

      case 'getMembers': {
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const encoded = encodeTag(tag);
        return await clashApiRequest(`/clans/${encoded}/members`);
      }

      case 'verifyToken': {
        if (!tag) return { ok: false, message: '缺少玩家标签' };
        if (!token) return { ok: false, message: '缺少 Token' };

        const encoded = encodeTag(tag);
        return await clashApiRequest(`/players/${encoded}/verifytoken`, {
          method: 'POST',
          body: { token }
        });
      }

      case 'health': {
        return {
          ok: true,
          service: 'cocApiService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim()
        };
      }

      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cocApiService 异常:', err);
    return {
      ok: false,
      message: '服务异常，请稍后重试',
      error: err.message
    };
  }
};