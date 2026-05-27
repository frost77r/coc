// cocApiService 云函数
// 统一代理 Clash of Clans API

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('../common/clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event, context) => {
  const { action, tag, token } = event || {};

  try {
    switch (action) {
      case 'getPlayer': {
        if (!tag) return { ok: false, message: '缺少玩家标签' };
        const encoded = encodeTag(tag);
        return await clashRequest(`/players/${encoded}`);
      }

      case 'getClan': {
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const encoded = encodeTag(tag);
        return await clashRequest(`/clans/${encoded}`);
      }

      case 'getMembers': {
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const encoded = encodeTag(tag);
        return await clashRequest(`/clans/${encoded}/members`);
      }

      case 'verifyToken': {
        if (!tag) return { ok: false, message: '缺少玩家标签' };
        if (!token) return { ok: false, message: '缺少 Token' };
        const encoded = encodeTag(tag);
        return await clashRequest(`/players/${encoded}/verifytoken`, {
          method: 'POST',
          body: { token }
        });
      }

      case 'health': {
        return {
          ok: true,
          service: 'cocApiService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length
        };
      }

      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cocApiService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};
