'use strict';

async function userService({ action, data = {}, openid }) {
  if (action === 'health') return { ok: true, service: 'userService' };
  if (!openid) throw Object.assign(new Error('未登录或登录已过期'), { status: 401 });

  try {
    const { getDb, now } = require('../db');
    switch (action) {
      case 'getProfile': {
        const db = getDb();
        const ts = now();
        db.prepare(`INSERT INTO coc_users (_openid, created_at, updated_at) VALUES (?, ?, ?)
          ON CONFLICT(_openid) DO NOTHING`).run(openid, ts, ts);
        const profile = db.prepare(`SELECT nickName, avatarUrl, created_at AS createdAt, updated_at AS updatedAt
          FROM coc_users WHERE _openid = ?`).get(openid);
        return { ok: true, profile };
      }
      case 'updateProfile': {
        const nickName = data.nickName === undefined ? null : String(data.nickName).trim().slice(0, 20);
        const avatarUrl = data.avatarUrl === undefined ? null : String(data.avatarUrl).trim();
        if (avatarUrl && !['http', 'cloud://', 'wxfile://'].some(prefix => avatarUrl.startsWith(prefix))) {
          return { ok: false, message: '头像 URL 格式不正确' };
        }
        // null 表示未传该字段，空字符串表示主动清空。
        getDb().prepare(`INSERT INTO coc_users (_openid, nickName, avatarUrl, created_at, updated_at)
          VALUES (@openid, COALESCE(@nickName, ''), COALESCE(@avatarUrl, ''), @ts, @ts)
          ON CONFLICT(_openid) DO UPDATE SET nickName = COALESCE(@nickName, nickName),
            avatarUrl = COALESCE(@avatarUrl, avatarUrl), updated_at = @ts`)
          .run({ openid, nickName, avatarUrl, ts: now() });
        return { ok: true };
      }
      case 'getLoginState': {
        const user = getDb().prepare('SELECT nickName, avatarUrl FROM coc_users WHERE _openid = ?').get(openid);
        const openidMasked = openid.length >= 10 ? `${openid.slice(0, 6)}****${openid.slice(-4)}` : openid;
        return { ok: true, loggedIn: true, openidMasked, hasProfile: !!(user?.nickName || user?.avatarUrl) };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('userService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}

module.exports = { userService };
