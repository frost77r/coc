// cocApiService 云函数
// 统一代理 Clash of Clans API
// 使用 Node.js 内置 https 模块，无第三方网络依赖

const cloud = require('wx-server-sdk');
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
  tag = tag.trim();
  if (!tag.startsWith('#')) {
    tag = '#' + tag;
  }
  return encodeURIComponent(tag);
}

/**
 * 使用 Node.js 内置 https 模块请求 Clash API
 * @param {string} path - API 路径，如 /clans/%23ABC123
 * @param {object} options - { method, body }
 * @returns {Promise<{ok: boolean, data?: object, status?: number, reason?: string, message?: string}>}
 */
function clashApiRequest(path, options = {}) {
  return new Promise((resolve) => {
    // 代理模式：通过代理服务器访问 Clash API
    const proxyBase = (process.env.COC_PROXY_BASE_URL || '').replace(/\/+$/, '');
    if (proxyBase) {
      const proxyUrl = new URL(`${proxyBase}${path}`);
      const method = options.method || 'GET';
      const httpModule = proxyUrl.protocol === 'https:' ? https : require('http');

      const reqOptions = {
        hostname: proxyUrl.hostname,
        port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
        path: proxyUrl.pathname + proxyUrl.search,
        method: method,
        headers: { 'Accept': 'application/json' },
        timeout: 15000
      };

      if (options.body) {
        const bodyStr = JSON.stringify(options.body);
        reqOptions.headers['Content-Type'] = 'application/json';
        reqOptions.headers['Content-Length'] = Buffer.byteLength(bodyStr);
      }

      const req = httpModule.request(reqOptions, (res) => {
        let rawData = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { rawData += chunk; });
        res.on('end', () => {
          const status = res.statusCode;
          if (status === 200) {
            try {
              resolve({ ok: true, data: JSON.parse(rawData) });
            } catch (e) {
              resolve({ ok: false, message: '代理返回数据解析失败' });
            }
            return;
          }
          let body = {};
          try { body = JSON.parse(rawData); } catch (e) {}
          resolve({ ok: false, status, reason: body.reason || '', message: body.message || `代理请求失败 (${status})` });
        });
      });

      req.on('timeout', () => { req.destroy(); resolve({ ok: false, message: '代理请求超时，请稍后重试' }); });
      req.on('error', (err) => { console.error('代理请求异常:', err); resolve({ ok: false, message: '代理请求失败，请稍后重试' }); });

      if (options.body) { req.write(JSON.stringify(options.body)); }
      req.end();
      return;
    }

    // 直连模式：直接请求 Clash API
    const apiKey = (process.env.COC_API_KEY || '').trim();
    if (!apiKey) {
      resolve({ ok: false, message: '后端未配置 COC_API_KEY 环境变量' });
      return;
    }

    const url = new URL(`${BASE_URL}${path}`);
    const method = options.method || 'GET';

    const reqOptions = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Accept': 'application/json'
      },
      timeout: 15000
    };

    if (options.body) {
      const bodyStr = JSON.stringify(options.body);
      reqOptions.headers['Content-Type'] = 'application/json';
      reqOptions.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = https.request(reqOptions, (res) => {
      let rawData = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        const status = res.statusCode;

        if (status === 200) {
          try {
            const data = JSON.parse(rawData);
            resolve({ ok: true, data });
          } catch (e) {
            resolve({ ok: false, message: 'API 返回数据解析失败' });
          }
          return;
        }

        let body = {};
        try { body = JSON.parse(rawData); } catch (e) {}

        const reason = body.reason || '';
        const message = body.message || '';

        if (status === 403) {
          if (reason === 'accessDenied.invalidIp' || reason === 'invalidIp' || message.includes('invalidIp')) {
            resolve({
              ok: false, status: 403, reason: 'invalidIp',
              message: 'Clash API Key 绑定 IP 与当前云函数出口 IP 不一致，请检查 Clash API 后台 Allowed IP。'
            });
            return;
          }
          if (reason === 'accessDenied' || reason === 'invalidAuthorization' || message.includes('authorization')) {
            resolve({
              ok: false, status: 403, reason: 'invalidAuthorization',
              message: 'Clash API Key 无效或未配置。'
            });
            return;
          }
          resolve({ ok: false, status: 403, reason, message: message || '访问被拒绝' });
          return;
        }

        if (status === 404) {
          resolve({ ok: false, status: 404, message: '标签不存在或格式错误' });
          return;
        }

        resolve({ ok: false, status, reason, message: message || `请求失败 (${status})` });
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

    if (options.body) {
      req.write(JSON.stringify(options.body));
    }

    req.end();
  });
}

exports.main = async (event, context) => {
  const { action, tag, token } = event;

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

      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cocApiService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};
