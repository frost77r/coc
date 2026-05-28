// signupService 云函数
// 处理 CWL 报名提交和查询
// 安全策略：玩家数据从 Clash API 获取，不信任客户端传入

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const COLLECTION = 'cwl_signups';

function normalizeTag(tag) {
  return (tag || '').trim().toUpperCase();
}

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
// 1. 玩家数据从 Clash API 获取，不信任客户端
// 2. verified 由服务端根据 token 验证结果决定
// 3. 客户端只传：clanTag, playerTag, status, mode, availableTime, heroUpgrading, note, 可选 token

async function submitSignup(event, openid) {
  const {
    eventId,
    clanTag: clientClanTag, playerTag, token,
    status, mode, availableTime, heroUpgrading, note
  } = event;

  // 确定部落标签：优先从赛事获取（服务端权威），否则用客户端传入
  let clanTag;
  let signupClanTag = '';
  let leaguePreference = '';
  let isMonthlyCwl = false;
  let eventTitle = '';
  let eventSeason = '';
  let targetClanTags = [];
  let targetClans = [];

  if (eventId) {
    // 赛事报名流程：查赛事，验证状态为 open
    const eventDoc = await db.collection('cwl_events').doc(eventId).get();
    if (!eventDoc.data) {
      return { ok: false, message: '赛事不存在' };
    }
    const evt = eventDoc.data;
    if (evt.status !== 'open') {
      return { ok: false, message: '该赛事已关闭报名' };
    }

    isMonthlyCwl = evt.type === 'monthly_cwl';
    eventTitle = evt.title || '';
    eventSeason = evt.season || '';
    targetClanTags = evt.clanTags || [];
    targetClans = evt.clans || [];

    if (isMonthlyCwl && targetClanTags.length > 0) {
      // monthly_cwl 多部落：从第一个部落取默认值，后面做多部落校验
      clanTag = targetClanTags[0];
      signupClanTag = targetClanTags[0];
    } else {
      clanTag = evt.clanTag;
      signupClanTag = evt.clanTag;
    }
    leaguePreference = evt.leaguePreference || '';
  } else {
    // 旧版流程（向后兼容）
    clanTag = clientClanTag;
    if (!clanTag) {
      return { ok: false, message: '缺少必要参数（clanTag 或 eventId）' };
    }
  }

  if (!playerTag) {
    return { ok: false, message: '缺少必要参数（playerTag）' };
  }

  const formattedPlayerTag = playerTag.startsWith('#') ? playerTag : '#' + playerTag;
  const encodedTag = encodeTag(formattedPlayerTag);

  // 1. 从 Clash API 获取玩家资料（服务端权威数据）
  const playerRes = await clashRequest(`/players/${encodedTag}`);
  if (!playerRes.ok) {
    return {
      ok: false,
      status: playerRes.status,
      reason: playerRes.reason || '',
      message: playerRes.message || '无法获取玩家资料，请检查玩家标签是否正确'
    };
  }
  const player = playerRes.data;

  // 2. 部落一致性校验
  if (!player.clan) {
    return {
      ok: false,
      reason: 'playerNoClan',
      message: '该玩家当前未加入任何部落，无法报名'
    };
  }

  const playerClanTag = normalizeTag(player.clan.tag);

  if (isMonthlyCwl && targetClanTags.length > 0) {
    // monthly_cwl：玩家当前部落必须在联赛部落列表中
    const inLeague = targetClanTags.some(t => normalizeTag(t) === playerClanTag);
    if (!inLeague) {
      return {
        ok: false,
        reason: 'playerNotInClan',
        message: '该玩家当前不在本期联赛部落中，无法报名'
      };
    }
    // 更新 clanTag 为玩家实际所在部落
    clanTag = player.clan.tag;
    signupClanTag = player.clan.tag;
  } else {
    // 旧版流程：单部落校验
    const formattedClanTag = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
    if (playerClanTag !== normalizeTag(formattedClanTag)) {
      return {
        ok: false,
        reason: 'playerNotInClan',
        message: '该玩家当前不在报名部落中，请检查玩家标签或部落标签'
      };
    }
  }

  // 3. 计算英雄数据（HOME_VILLAGE）
  const heroes = (player.heroes || [])
    .filter(h => h.village === 'home' || !h.village)
    .map(h => ({ name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village }));
  const heroTotalLevel = heroes.reduce((sum, h) => sum + (h.level || 0), 0);

  // 4. 身份验证（可选）—— token 验证失败不阻止报名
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

  // 5. monthly_cwl 自动通过，旧流程保持 pending
  const reviewStatus = isMonthlyCwl ? 'approved' : 'pending';

  // 6. 查找已有记录（赛事报名用 eventId 去重，旧版用 clanTag 去重）
  let existingQuery;
  if (eventId) {
    existingQuery = { _openid: openid, eventId: eventId, playerTag: formattedPlayerTag };
  } else {
    const formattedClanTag = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
    existingQuery = { _openid: openid, clanTag: formattedClanTag, playerTag: formattedPlayerTag };
  }
  const existing = await db.collection(COLLECTION).where(existingQuery).get();

  const formattedClanTagFinal = clanTag.startsWith('#') ? clanTag : '#' + clanTag;

  const record = {
    _openid: openid,
    eventId: eventId || '',
    clanTag: formattedClanTagFinal,
    signupClanTag: signupClanTag,
    clanName: player.clan ? player.clan.name : '',
    playerTag: formattedPlayerTag,
    playerName: player.name || '',
    townHallLevel: player.townHallLevel || 0,
    heroTotalLevel,
    heroes,
    trophies: player.trophies || 0,
    warPreference: player.warPreference || '',
    playerClanTag: player.clan ? player.clan.tag : '',
    playerClanName: player.clan ? player.clan.name : '',
    status: status || '报名',
    mode: mode || '都可以',
    leaguePreference: leaguePreference,
    availableTime: availableTime || '',
    heroUpgrading: heroUpgrading || '否',
    note: note || '',
    verified,
    source: 'api',
    adminReviewStatus: reviewStatus,
    assignedMode: '',
    eventTitle: eventTitle,
    eventSeason: eventSeason,
    targetClanTags: targetClanTags,
    targetClans: targetClans,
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
