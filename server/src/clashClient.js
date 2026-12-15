'use strict';
/**
 * 统一 Clash API 客户端，复刻原云函数 clashClient.js 语义：
 * 优先走 coc-proxy（COC_PROXY_BASE_URL，默认本机 127.0.0.1:3000，Key 在代理侧），
 * 否则用 COC_API_KEY 直连官方 API。
 * 返回 { ok, data?, status?, reason?, message? }，不抛异常（与原实现一致）。
 */
const config = require('./config');

const DIRECT_BASE_URL = 'https://api.clashofclans.com/v1';

function encodeTag(tag) {
  if (!tag) return '';
  tag = String(tag).trim();
  if (!tag.startsWith('#')) tag = '#' + tag;
  return encodeURIComponent(tag);
}

function buildQuery(params) {
  if (!params || typeof params !== 'object') return '';
  const parts = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? '?' + parts.join('&') : '';
}

function buildPath(path, query) {
  if (!query || typeof query !== 'object') return path;
  return path + buildQuery(query);
}

async function clashRequest(path, options = {}) {
  const method = options.method || 'GET';
  const bodyStr = options.body ? JSON.stringify(options.body) : '';
  const useProxy = !!config.cocProxyBaseUrl;
  const base = useProxy ? config.cocProxyBaseUrl : DIRECT_BASE_URL;
  if (!useProxy && !config.cocApiKey) {
    return { ok: false, message: '后端未配置 COC_PROXY_BASE_URL 环境变量' };
  }
  const headers = { Accept: 'application/json' };
  if (!useProxy) headers.Authorization = `Bearer ${config.cocApiKey}`;
  if (bodyStr) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(base + path, {
      method,
      headers,
      body: bodyStr || undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      return { ok: false, message: useProxy ? '代理请求超时，请稍后重试' : '请求超时，请稍后重试' };
    }
    console.error(useProxy ? '代理请求异常:' : 'Clash API 请求异常:', err && err.message);
    return { ok: false, message: useProxy ? '代理请求失败，请稍后重试' : '网络请求失败，请稍后重试' };
  }

  const body = await res.json().catch(() => null);
  const status = res.status;

  if (useProxy) {
    if (!body) return { ok: false, status, message: '代理返回数据解析失败' };
    if (typeof body.ok === 'boolean') return body; // 代理格式 {ok,data,...} 直接透传
    if (status >= 200 && status < 300) return { ok: true, data: body };
    return { ok: false, status, reason: body.reason || '', message: body.message || `代理请求失败 (${status})` };
  }

  // 直连模式（与原 directClashRequest 对齐）
  if (status === 200) {
    return body ? { ok: true, data: body } : { ok: false, message: 'API 返回数据解析失败' };
  }
  const reason = (body && body.reason) || '';
  const message = (body && body.message) || '';
  if (status === 403) {
    if (reason === 'accessDenied.invalidIp' || reason === 'invalidIp' || message.includes('invalidIp')) {
      return { ok: false, status: 403, reason: 'invalidIp', message: 'Clash API Key 绑定 IP 不一致' };
    }
    if (reason === 'accessDenied' || reason === 'invalidAuthorization' || message.includes('authorization')) {
      return { ok: false, status: 403, reason: 'invalidAuthorization', message: 'Clash API Key 无效' };
    }
    return { ok: false, status: 403, reason, message: message || '访问被拒绝' };
  }
  if (status === 404) return { ok: false, status: 404, reason, message: '标签不存在或格式错误' };
  return { ok: false, status, reason, message: message || `请求失败 (${status})` };
}

module.exports = { encodeTag, buildQuery, buildPath, clashRequest };
