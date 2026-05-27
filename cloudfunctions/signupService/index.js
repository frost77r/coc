// signupService 云函数
// 处理 CWL 报名提交和查询
// 安全策略：玩家数据从 Clash API 获取，不信任客户端传入

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('../common/clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const COLLECTION = 'cwl_signups';

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'submitSignup': return await submitSignup(event, openid);
      case 'getMySignups': return await getMySignups(event, openid);
      case 'health': {
        return {
          ok: true,
          service: 'signupService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length
        };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('signupService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== submitSignup ==========
// 安全规则：
// 1. 玩家数据（playerName, townHallLevel, heroes, trophies, warPreference）从 Clash API 获取
// 2. verified 由服务端根据 token 验证结果决定，不信任客户端
// 3. 客户端只传：clanTag, playerTag, status, mode, availableTime, heroUpgrading, note, 可选 token

async function submitSignup(event, openid) {
  const {
    clanTag, playerTag, token,
    status, mode, availableTime, heroUpgrading, note
  } = event;

  if (!clanTag || !playerTag) {
    return { ok: false, message: '缺少必要参数（clanTag、playerTag）' };
  }

  const formattedClanTag = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
  const formattedPlayerTag = playerTag.startsWith('#') ? playerTag : '#' + playerTag;
  const encodedTag = encodeTag(formattedPlayerTag);

  // 1. 从 Clash API 获取玩家资料（服务端权威数据）
  const playerRes = await clashRequest(`/players/${encodedTag}`);
  if (!playerRes.ok) {
    return { ok: false, message: '无法获取玩家资料，请检查玩家标签是否正确' };
  }
  const player = playerRes.data;

  // 2. 计算英雄数据（HOME_VILLAGE）
  const heroes = (player.heroes || [])
    .filter(h => h.village === 'home' || !h.village)
    .map(h => ({ name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village }));
  const heroTotalLevel = heroes.reduce((sum, h) => sum + (h.level || 0), 0);

  // 3. 身份验证（可选）
  let verified = false;
  if (token && token.trim()) {
    const verifyRes = await clashRequest(`/players/${encodedTag}/verifytoken`, {
      method: 'POST',
      body: { token: token.trim() }
    });
    if (verifyRes.ok && verifyRes.data) {
      const s = verifyRes.data.status;
      if (s === 'ok' || s === 'OK' || s === 'valid') {
        verified = true;
      }
    }
  }

  const now = db.serverDate();

  // 4. 查找已有记录
  const existing = await db.collection(COLLECTION).where({
    _openid: openid,
    clanTag: formattedClanTag,
    playerTag: formattedPlayerTag
  }).get();

  const record = {
    _openid: openid,
    clanTag: formattedClanTag,
    playerTag: formattedPlayerTag,
    playerName: player.name || '',
    townHallLevel: player.townHallLevel || 0,
    heroTotalLevel,
    heroes,
    trophies: player.trophies || 0,
    warPreference: player.warPreference || '',
    status: status || '报名',
    mode: mode || '都可以',
    availableTime: availableTime || '',
    heroUpgrading: heroUpgrading || '否',
    note: note || '',
    verified,
    updatedAt: now
  };

  if (existing.data && existing.data.length > 0) {
    await db.collection(COLLECTION).doc(existing.data[0]._id).update({ data: record });
    return { ok: true, id: existing.data[0]._id, updated: true, playerName: player.name, verified };
  } else {
    record.createdAt = now;
    const result = await db.collection(COLLECTION).add({ data: record });
    return { ok: true, id: result._id, created: true, playerName: player.name, verified };
  }
}

// ========== getMySignups ==========

async function getMySignups(event, openid) {
  const { clanTag } = event;
  const query = { _openid: openid };
  if (clanTag) query.clanTag = clanTag;

  const result = await db.collection(COLLECTION)
    .where(query)
    .orderBy('createdAt', 'desc')
    .get();

  return { ok: true, records: result.data };
}
