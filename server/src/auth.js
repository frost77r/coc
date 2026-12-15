'use strict';
/**
 * 登录流骨架：小程序 wx.login 拿 code → POST /api/auth/login {code}
 * → 服务器用 AppID+AppSecret 调微信 code2session 换 openid/session_key
 * → upsert users 表（数据层阶段）→ 自发签名 token 返回小程序。
 * AppSecret 未配置时明确报错，不做任何假登录。
 */
const crypto = require('crypto');
const config = require('./config');

function signToken(payload) {
  if (!config.tokenSecret) throw new Error('TOKEN_SECRET 未配置');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', config.tokenSecret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!config.tokenSecret || !token) return null;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const expect = crypto.createHmac('sha256', config.tokenSecret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectBuf = Buffer.from(expect);
  if (sigBuf.length !== expectBuf.length || !crypto.timingSafeEqual(sigBuf, expectBuf)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

async function login(code) {
  if (!config.wxAppId || !config.wxAppSecret) {
    const err = new Error('微信登录未就绪：WX_APPID/WX_APPSECRET 未配置（AppSecret 需管理员在小程序后台生成后写入服务器环境变量）');
    err.status = 503;
    throw err;
  }
  if (!code) { const e = new Error('缺少 code'); e.status = 400; throw e; }
  const url = 'https://api.weixin.qq.com/sns/jscode2session'
    + `?appid=${encodeURIComponent(config.wxAppId)}`
    + `&secret=${encodeURIComponent(config.wxAppSecret)}`
    + `&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  const data = await res.json();
  if (data.errcode) {
    const err = new Error(`code2session 失败: ${data.errcode} ${data.errmsg || ''}`);
    err.status = 401;
    throw err;
  }
  // TODO(数据层阶段): 按 openid upsert users，session_key 只存服务器、绝不下发
  const now = Math.floor(Date.now() / 1000);
  const token = signToken({ openid: data.openid, iat: now, exp: now + config.tokenTtlSeconds });
  return { token, expiresIn: config.tokenTtlSeconds };
}

module.exports = { login, verifyToken };
