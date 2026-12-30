'use strict';
// 配置只从环境变量读；启动时加载服务根目录 .env（服务器上权限 600），已存在的环境变量优先。
const fs = require('fs');
const path = require('path');

(function loadDotEnv() {
  const envPath = process.env.ENV_FILE || path.join(__dirname, '..', '.env');
  let text;
  try { text = fs.readFileSync(envPath, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let value = m[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
})();

module.exports = {
  port: Number(process.env.PORT || 3100),
  host: process.env.HOST || '127.0.0.1', // 只听本地，由反代对外
  wxAppId: process.env.WX_APPID || '',
  wxAppSecret: process.env.WX_APPSECRET || '', // 未生成前留空，登录接口明确 503
  wxSubscribeTemplateId: (process.env.WX_SUBSCRIBE_TEMPLATE_ID || '').trim(),
  wxSubscribePage: (process.env.WX_SUBSCRIBE_PAGE || 'pages/toolbox/upgrade-alerts/index').trim(),
  wxSubscribeFieldMap: (process.env.WX_SUBSCRIBE_FIELD_MAP || '').trim(),
  wxSubscribeState: (process.env.WX_SUBSCRIBE_STATE || 'formal').trim(),
  reminderPollIntervalMs: Math.max(30_000, Number(process.env.REMINDER_POLL_INTERVAL_MS || 120_000)),
  warMonitorToken: (process.env.WAR_MONITOR_TOKEN || '').trim(),
  vlmApiUrl: (process.env.VLM_API_URL || 'https://open.bigmodel.cn/api/paas/v4/chat/completions').trim(),
  vlmApiKey: (process.env.VLM_API_KEY || '').trim(),
  vlmModel: (process.env.VLM_MODEL || 'glm-4v-flash').trim(),
  vlmProxyUrl: (process.env.VLM_PROXY_URL || '').trim(),
  tokenSecret: process.env.TOKEN_SECRET || '',
  tokenTtlSeconds: Number(process.env.TOKEN_TTL_SECONDS || 7 * 24 * 3600),
  // Clash API：优先走现有 coc-proxy（Key 只在代理侧），直连为备选
  cocProxyBaseUrl: (process.env.COC_PROXY_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, ''),
  cocApiKey: process.env.COC_API_KEY || '',
  clashKingToken: process.env.CLASHKING_TOKEN || '',
  databaseUrl: process.env.DATABASE_URL || '',
  rateLimitPerMinute: Number(process.env.RATE_LIMIT_PER_MINUTE || 120),
  cacheMaxEntries: Number(process.env.CACHE_MAX_ENTRIES || 500),
  sqlitePath: process.env.SQLITE_PATH || '/opt/coc-api/data/coc.db',
  allowDevLogin: process.env.ALLOW_DEV_LOGIN === '1',
};
