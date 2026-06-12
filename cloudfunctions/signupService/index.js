// signupService 云函数
// 处理 CWL 报名提交和查询
// 安全策略：玩家数据从 Clash API 获取，不信任客户端传入
// 手动修改字段优先于 API 数据

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const COLLECTION = 'cwl_signups';
const GROUP_MEMBERS_COL = 'clan_group_members';

function normalizeTag(tag) {
  return (tag || '').trim().toUpperCase();
}

// 英雄中文名映射
const HERO_NAME_MAP = {
  'Barbarian King': '蛮王',
  'Archer Queen': '女王',
  'Grand Warden': '咏王',
  'Royal Champion': '闰土',
  'Minion Prince': '王子',
  'Spirit Fox': '灵狐'
};

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'submitSignup': return await submitSignup(event, openid);
      case 'getMySignups': return await getMySignups(event, openid);
      case 'deleteSignup': return await deleteSignup(event, openid);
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
// 入参：
//   eventId, joinToken/joinCode, playerTag,
//   manualPlayerName, manualTownHallLevel, manualHeroesForWar,
//   darkElixirMatch, preferredClanTag, preferredClanName, preferredWarLeagueName,
//   note, token, resetAssigned

async function submitSignup(event, openid) {
  const {
    eventId,
    joinToken, joinCode,
    playerTag: rawPlayerTag,
    manualPlayerName, manualTownHallLevel, manualHeroesForWar,
    darkElixirMatch, darkElixirMatchValue,
    heroConfig,
    // 新逻辑：固定联赛意向
    leaguePreference, leaguePreferenceText,
    // 旧逻辑兼容：preferredClanName 现在保存 leaguePreferenceText
    preferredClanTag, preferredClanName, preferredWarLeagueName,
    signupClanTag, signupClanName,
    note, token,
    resetAssigned
  } = event;

  // 1. 校验 playerTag
  if (!rawPlayerTag || !rawPlayerTag.trim()) {
    return { ok: false, message: '请输入玩家标签' };
  }
  const formattedPlayerTag = rawPlayerTag.trim().startsWith('#')
    ? rawPlayerTag.trim().toUpperCase()
    : '#' + rawPlayerTag.trim().toUpperCase();

  // 2. 校验赛事和报名入口
  if (!eventId) {
    return { ok: false, message: '缺少赛事 ID' };
  }

  const eventDoc = await db.collection('cwl_events').doc(eventId).get();
  if (!eventDoc.data) {
    return { ok: false, message: '赛事不存在' };
  }
  const evt = eventDoc.data;
  if (evt.status !== 'open') {
    return { ok: false, message: '当前报名已关闭' };
  }

  // 检查报名截止时间
  if (evt.signupDeadline) {
    const deadline = new Date(evt.signupDeadline);
    if (!isNaN(deadline.getTime()) && new Date() > deadline) {
      return { ok: false, message: '报名已截止' };
    }
  }

  // 验证报名入口：joinToken 或 joinCode
  let accessValid = false;
  if (joinToken && evt.joinToken === joinToken) {
    accessValid = true;
  }
  if (joinCode && evt.joinCode && evt.joinCode.toUpperCase() === joinCode.toUpperCase()) {
    accessValid = true;
  }
  // 新逻辑：如果赛事属于部落组，部落组成员自动有权限
  let groupMemberInfo = null;
  if (!evt.groupId) {
    return { ok: false, message: '旧联赛数据已失效，请从部落组报名入口进入' };
  }
  if (evt.groupId) {
    try {
      const memberRes = await db.collection(GROUP_MEMBERS_COL).where({
        groupId: evt.groupId,
        _openid: openid,
        status: 'active'
      }).limit(1).get();
      if (memberRes.data && memberRes.data.length > 0) {
        accessValid = true;
        groupMemberInfo = memberRes.data[0];
      } else {
        return { ok: false, message: '你不是该部落组成员，无法报名' };
      }
    } catch (e) {
      console.warn('校验部落组成员失败:', e.message);
      return { ok: false, message: '校验部落组成员失败，请稍后重试' };
    }
  }
  // 也允许首领直接操作（通过 eventId 且是事件创建者或部落管理）
  if (!accessValid) {
    return { ok: false, message: '报名入口无效，请使用正确的报名链接或报名码' };
  }

  const isMonthlyCwl = evt.type === 'monthly_cwl';
  const eventTitle = evt.title || '';
  const eventSeason = evt.season || '';
  const targetClanTags = evt.clanTags || [];
  const targetClans = evt.clans || [];

  const chosenClanTag = normalizeTag(signupClanTag || preferredClanTag || '');

  // 如果 event.clanTags 有值，必须选择部落
  if (targetClanTags.length > 0 && !chosenClanTag) {
    return { ok: false, message: '请选择报名部落' };
  }

  if (chosenClanTag && targetClanTags.length > 0 && !targetClanTags.map(normalizeTag).includes(chosenClanTag)) {
    return { ok: false, message: '选择的报名部落不属于本次联赛' };
  }
  const chosenClan = targetClans.find(c => normalizeTag(c.clanTag) === chosenClanTag) || {};
  const chosenClanName = chosenClan.clanName || chosenClan.name || '';

  // 3. 从 Clash API 获取玩家资料
  const encodedTag = encodeTag(formattedPlayerTag);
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

  // 4. Token 可选验证
  let verified = false;
  if (token && token.trim()) {
    try {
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
    } catch (e) {
      console.warn('Token 验证失败:', e.message);
    }
  }

  // 5. 提取 API 数据
  const apiPlayerName = player.name || '';
  const apiTownHallLevel = player.townHallLevel || 0;
  const currentClanTag = player.clan ? normalizeTag(player.clan.tag) : '';
  const currentClanName = player.clan ? player.clan.name : '';

  // 6. 处理英雄数据
  const apiHeroesForWar = (player.heroes || [])
    .filter(h => h.village === 'home' || !h.village)
    .map(h => ({
      name: h.name,
      nameText: HERO_NAME_MAP[h.name] || h.name,
      level: h.level || 0,
      maxLevel: h.maxLevel || 0,
      available: true
    }));

  const apiHeroTotalLevel = apiHeroesForWar.reduce((sum, h) => sum + h.level, 0);

  // 7. 合并手动修改
  const playerName = (manualPlayerName && manualPlayerName.trim()) || apiPlayerName;
  const townHallLevel = (manualTownHallLevel && parseInt(manualTownHallLevel)) || apiTownHallLevel;

  let heroesForWar = apiHeroesForWar;
  if (manualHeroesForWar && Array.isArray(manualHeroesForWar) && manualHeroesForWar.length > 0) {
    // 合并：保留 API 结构，覆盖 level 和 available
    heroesForWar = apiHeroesForWar.map(apiH => {
      const manual = manualHeroesForWar.find(m => m.name === apiH.name);
      if (manual) {
        return {
          ...apiH,
          level: manual.level !== undefined ? manual.level : apiH.level,
          available: manual.available !== undefined ? manual.available : apiH.available
        };
      }
      return apiH;
    });
    // 如果手动传了 API 中没有的英雄，也追加
    manualHeroesForWar.forEach(m => {
      if (!heroesForWar.find(h => h.name === m.name)) {
        heroesForWar.push({
          name: m.name,
          nameText: HERO_NAME_MAP[m.name] || m.nameText || m.name,
          level: m.level || 0,
          maxLevel: m.maxLevel || 0,
          available: m.available !== undefined ? m.available : true
        });
      }
    });
  }

  const heroTotalLevel = heroesForWar.reduce((sum, h) => sum + (h.level || 0), 0);
  const availableHeroTotalLevel = heroesForWar
    .filter(h => h.available !== false)
    .reduce((sum, h) => sum + (h.level || 0), 0);

  // 8. 计算 matchStatus
  let matchStatus = 'unassigned';
  let matchedClanTag = '';
  let matchedClanName = '';

  if (!currentClanTag) {
    matchStatus = 'noClan';
  } else if (targetClanTags.length > 0) {
    const matched = targetClans.find(c => normalizeTag(c.clanTag) === currentClanTag);
    if (matched) {
      matchStatus = 'matched';
      matchedClanTag = matched.clanTag;
      matchedClanName = matched.clanName || '';
    }
  }

  const now = db.serverDate();

  // 9. 构建记录
  const record = {
    _openid: openid,
    eventId,
    eventTitle,
    eventSeason,

    playerTag: formattedPlayerTag,
    playerName,
    townHallLevel,

    apiPlayerName,
    apiTownHallLevel,
    apiHeroesForWar,
    apiHeroTotalLevel,

    heroesForWar,
    heroTotalLevel,
    availableHeroTotalLevel,

    darkElixirMatchValue: (darkElixirMatchValue === null || darkElixirMatchValue === undefined || darkElixirMatchValue === '')
      ? null
      : (isNaN(Number(darkElixirMatchValue)) ? null : Number(darkElixirMatchValue)),

    heroConfig: heroConfig || '',

    // 新逻辑：固定联赛意向
    leaguePreference: leaguePreference || '',
    leaguePreferenceText: leaguePreferenceText || '',

    preferredClanTag: chosenClanTag,
    preferredClanName: signupClanName || chosenClanName || preferredClanName || leaguePreferenceText || '听安排',
    preferredWarLeagueName: preferredWarLeagueName || chosenClan.warLeagueName || '',
    signupClanTag: chosenClanTag,
    signupClanName: signupClanName || chosenClanName || preferredClanName || '',

    currentClanTag,
    currentClanName,

    matchedClanTag,
    matchedClanName,
    matchStatus,

    note: note || '',
    verified,
    source: 'api',
    adminReviewStatus: isMonthlyCwl ? 'approved' : 'pending',

    targetClanTags,
    targetClans,

    // 部落组信息
    groupId: evt.groupId || '',
    groupRoleAtSignup: groupMemberInfo ? groupMemberInfo.role : '',

    updatedAt: now
  };

  // 不覆盖首领已设置的分配字段，除非明确传入 resetAssigned
  if (resetAssigned) {
    record.assignedClanTag = '';
    record.assignedClanName = '';
    record.assignedGroup = '';
    record.assignedSource = 'signup';
  }

  // 10. 去重：eventId + playerTag
  const existing = await db.collection(COLLECTION).where({
    eventId,
    playerTag: formattedPlayerTag
  }).get();

  if (existing.data && existing.data.length > 0) {
    const existingDoc = existing.data[0];
    let warning = null;

    const prevSignupClanTag = existingDoc.signupClanTag || existingDoc.preferredClanTag || '';
    const prevAssignedClanTag = existingDoc.assignedClanTag || '';
    // 首领手动调整过：assignedClanTag 和 signupClanTag 不同
    const isManualAdjusted = prevAssignedClanTag
      && prevSignupClanTag
      && normalizeTag(prevAssignedClanTag) !== normalizeTag(prevSignupClanTag);

    if (resetAssigned) {
      // 明确重置，不保留
    } else if (!prevAssignedClanTag || !isManualAdjusted) {
      // 没有分配过，或当前分配就是报名部落 → 同步默认分配
      record.assignedClanTag = chosenClanTag;
      record.assignedClanName = signupClanName || chosenClanName || preferredClanName || '';
      record.assignedSource = 'signup';
    } else {
      // 首领已手动调整，保留首领的分配
      record.assignedClanTag = existingDoc.assignedClanTag;
      record.assignedClanName = existingDoc.assignedClanName;
      record.assignedSource = existingDoc.assignedSource || 'admin';
      if (existingDoc.assignedGroup) record.assignedGroup = existingDoc.assignedGroup;
      if (existingDoc.assignedAt) record.assignedAt = existingDoc.assignedAt;
      if (existingDoc.assignedBy) record.assignedBy = existingDoc.assignedBy;
      warning = '该账号已被首领调整分配，修改报名部落不会自动改变最终分配。';
    }

    await db.collection(COLLECTION).doc(existingDoc._id).update({ data: record });
    return {
      ok: true,
      id: existingDoc._id,
      updated: true,
      created: false,
      warning,
      playerName,
      playerTag: formattedPlayerTag,
      verified,
      matchStatus,
      preferredClanName: record.preferredClanName,
      preferredClanTag: record.preferredClanTag,
      signupClanTag: record.signupClanTag,
      signupClanName: record.signupClanName
    };
  } else {
    // 新记录：默认分配到报名部落
    record.assignedClanTag = chosenClanTag;
    record.assignedClanName = signupClanName || chosenClanName || preferredClanName || '';
    record.assignedSource = 'signup';
    record.assignedGroup = '';
    record.createdAt = now;
    const result = await db.collection(COLLECTION).add({ data: record });
    return {
      ok: true,
      id: result._id,
      created: true,
      updated: false,
      playerName,
      playerTag: formattedPlayerTag,
      verified,
      matchStatus,
      preferredClanName: record.preferredClanName,
      preferredClanTag: record.preferredClanTag,
      signupClanTag: record.signupClanTag,
      signupClanName: record.signupClanName
    };
  }
}

// ========== getMySignups ==========

async function getMySignups(event, openid) {
  const { groupId, eventId, playerTag } = event;
  const query = { _openid: openid };

  if (groupId) {
    // 校验当前用户是该 groupId 的 active 成员
    try {
      const memberRes = await db.collection(GROUP_MEMBERS_COL).where({
        groupId,
        _openid: openid,
        status: 'active'
      }).limit(1).get();
      if (!memberRes.data || memberRes.data.length === 0) {
        return { ok: false, message: '你不是该部落组成员' };
      }
    } catch (e) {
      return { ok: false, message: '校验部落组成员失败' };
    }
    query.groupId = groupId;
  }

  if (eventId) query.eventId = eventId;

  if (playerTag) {
    let normalizedPlayerTag = playerTag.trim();
    if (!normalizedPlayerTag.startsWith('#')) normalizedPlayerTag = '#' + normalizedPlayerTag;
    normalizedPlayerTag = normalizedPlayerTag.toUpperCase();
    query.playerTag = normalizedPlayerTag;
  }

  const result = await db.collection(COLLECTION)
    .where(query)
    .orderBy('createdAt', 'desc')
    .get();

  return { ok: true, records: result.data };
}

// ========== deleteSignup ==========

async function deleteSignup(event, openid) {
  const { eventId, playerTag: rawPlayerTag } = event;

  if (!eventId) {
    return { ok: false, message: '缺少赛事 ID' };
  }

  if (!rawPlayerTag || !rawPlayerTag.trim()) {
    return { ok: false, message: '缺少玩家标签' };
  }

  const formattedPlayerTag = rawPlayerTag.trim().startsWith('#')
    ? rawPlayerTag.trim().toUpperCase()
    : '#' + rawPlayerTag.trim().toUpperCase();

  // 1. 校验赛事
  const eventDoc = await db.collection('cwl_events').doc(eventId).get();
  if (!eventDoc.data) {
    return { ok: false, message: '赛事不存在' };
  }
  const evt = eventDoc.data;

  if (evt.status !== 'open') {
    return { ok: false, message: '报名已关闭，不能取消报名' };
  }

  // 检查截止时间
  if (evt.signupDeadline) {
    const deadline = new Date(evt.signupDeadline);
    if (!isNaN(deadline.getTime()) && new Date() > deadline) {
      return { ok: false, message: '报名已截止，不能取消报名' };
    }
  }

  // 2. 校验部落组成员
  if (evt.groupId) {
    try {
      const memberRes = await db.collection(GROUP_MEMBERS_COL).where({
        groupId: evt.groupId,
        _openid: openid,
        status: 'active'
      }).limit(1).get();
      if (!memberRes.data || memberRes.data.length === 0) {
        return { ok: false, message: '你不是该部落组成员' };
      }
    } catch (e) {
      return { ok: false, message: '校验部落组成员失败' };
    }
  }

  // 3. 查找报名记录
  const existing = await db.collection(COLLECTION).where({
    eventId,
    playerTag: formattedPlayerTag,
    _openid: openid
  }).get();

  if (!existing.data || existing.data.length === 0) {
    return { ok: false, message: '未找到该报名记录' };
  }

  const record = existing.data[0];

  // 4. 检查是否已被分配
  if (record.assignedClanTag || record.assignedClanName) {
    return { ok: false, message: '该账号已被分配，请联系首领调整。' };
  }

  // 5. 删除
  await db.collection(COLLECTION).doc(record._id).remove();

  return {
    ok: true,
    message: '删除成功',
    playerTag: formattedPlayerTag,
    playerName: record.playerName,
    signupClanName: record.signupClanName || record.preferredClanName || ''
  };
}
