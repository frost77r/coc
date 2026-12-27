'use strict';

/**
 * 微信小程序服务端订阅消息发送客户端
 * - 自动缓存 access_token（提前 5 分钟过期刷新）
 * - 支持通过 WX_SUBSCRIBE_FIELD_MAP 适配任意微信订阅模板字段名
 * - 自动截断 thing* 字段（微信限制 <= 20 字符）
 */
const config = require('./config');

let tokenCache = { token: '', expiresAtMs: 0 };

const DEFAULT_FIELD_MAP = {
  account: 'thing1',
  item: 'thing2',
  time: 'time3',
  note: 'thing4',
};

function getFieldMap() {
  if (!config.wxSubscribeFieldMap) return DEFAULT_FIELD_MAP;
  try {
    const parsed = JSON.parse(config.wxSubscribeFieldMap);
    if (parsed && typeof parsed === 'object') {
      return { ...DEFAULT_FIELD_MAP, ...parsed };
    }
  } catch (err) {
    console.warn('[wxSubscribe] invalid WX_SUBSCRIBE_FIELD_MAP, using default:', err.message);
  }
  return DEFAULT_FIELD_MAP;
}

function clampThing(text, maxLen = 20) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '升级已完工';
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(1, maxLen - 1)) + '…';
}

function formatShanghaiTime(ms) {
  const dt = new Date(Number(ms) || Date.now());
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`;
}

function buildSubscribePayloadData({ accountLabel, itemSummary, finishAtMs, note }) {
  const fieldMap = getFieldMap();
  const data = {};
  if (fieldMap.account) data[fieldMap.account] = { value: clampThing(accountLabel, 20) };
  if (fieldMap.item) data[fieldMap.item] = { value: clampThing(itemSummary, 20) };
  if (fieldMap.time) data[fieldMap.time] = { value: formatShanghaiTime(finishAtMs) };
  if (fieldMap.note) data[fieldMap.note] = { value: clampThing(note || '请上线开启下一项升级', 20) };
  return data;
}

async function getAccessToken(forceRefresh = false) {
  if (!forceRefresh && tokenCache.token && tokenCache.expiresAtMs > Date.now()) {
    return tokenCache.token;
  }
  if (!config.wxAppId || !config.wxAppSecret) {
    throw new Error('未配置 WX_APPID 或 WX_APPSECRET');
  }
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(config.wxAppId)}&secret=${encodeURIComponent(config.wxAppSecret)}`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
  const body = await resp.json();
  if (!body || !body.access_token) {
    throw new Error(`获取微信 access_token 失败: ${body ? `${body.errcode} ${body.errmsg}` : resp.status}`);
  }
  const ttlSec = Math.max(120, Number(body.expires_in || 7200) - 300);
  tokenCache = { token: body.access_token, expiresAtMs: Date.now() + ttlSec * 1000 };
  return tokenCache.token;
}

async function sendSubscribeMessage({ openid, templateId, page, data }) {
  const tplId = templateId || config.wxSubscribeTemplateId;
  if (!tplId) return { ok: false, errcode: -1, errmsg: '未配置订阅消息模板 ID' };
  if (!openid) return { ok: false, errcode: -2, errmsg: '缺少 openid' };

  const attempt = async (forceToken) => {
    const accessToken = await getAccessToken(forceToken);
    const url = `https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${encodeURIComponent(accessToken)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        touser: openid,
        template_id: tplId,
        page: page || config.wxSubscribePage || 'pages/toolbox/upgrade-alerts/index',
        miniprogram_state: config.wxSubscribeState || 'formal',
        lang: 'zh_CN',
        data,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return await resp.json();
  };

  let res = await attempt(false);
  if (res && (res.errcode === 40001 || res.errcode === 42001)) {
    res = await attempt(true);
  }
  const errcode = Number(res && res.errcode != null ? res.errcode : -1);
  return {
    ok: errcode === 0,
    errcode,
    errmsg: (res && res.errmsg) || '',
    quotaExhausted: errcode === 43101,
    ...(errcode !== 0 ? (console.warn('[wxSubscribe] send failed:', errcode, (res && res.errmsg) || ''), {}) : {}),
  };
}

function resetTokenCache() {
  tokenCache = { token: '', expiresAtMs: 0 };
}

module.exports = {
  getFieldMap,
  clampThing,
  formatShanghaiTime,
  buildSubscribePayloadData,
  getAccessToken,
  sendSubscribeMessage,
  resetTokenCache,
};
