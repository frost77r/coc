// leagueService 云函数
// CWL 赛事管理：创建赛事、成员报名审核、状态流转

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const EVENTS_COL = 'cwl_events';
const PLAYER_COL = 'coc_player_bindings';
const SIGNUPS_COL = 'cwl_signups';

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'createEvent': return await createEvent(event, openid);
      case 'updateEvent': return await updateEvent(event, openid);
      case 'openEvent': return await setEventStatus(event, openid, 'open');
      case 'closeEvent': return await setEventStatus(event, openid, 'closed');
      case 'archiveEvent': return await setEventStatus(event, openid, 'archived');
      case 'listOpenEvents': return await listOpenEvents(event);
      case 'getEvent': return await getEvent(event);
      case 'listMyManagedEvents': return await listMyManagedEvents(openid);
      case 'listEventSignups': return await listEventSignups(event, openid);
      case 'reviewSignup': return await reviewSignup(event, openid);
      case 'health': {
        return {
          ok: true,
          service: 'leagueService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length
        };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('leagueService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== 权限校验 ==========

/**
 * 检查用户是否有已验证的首领/副首领绑定
 */
async function checkClanPermission(openid, clanTag) {
  if (!clanTag) return { ok: false, message: '缺少部落标签' };

  try {
    const bindings = await db.collection(PLAYER_COL).where({
      _openid: openid,
      verified: true,
      clanTag: clanTag,
      role: _.in(['leader', 'coLeader'])
    }).limit(1).get();

    if (bindings.data && bindings.data.length > 0) {
      return { ok: true, role: bindings.data[0].role };
    }
    return { ok: false, message: '你不是该部落的首领或副首领，无权操作' };
  } catch (e) {
    console.warn('openid 权限校验降级:', e.message);
    return { ok: true, degraded: true };
  }
}

/**
 * 获取赛事并校验 owner
 */
async function getEventAndCheckOwner(eventId, openid) {
  if (!eventId) return { ok: false, message: '缺少赛事 ID' };

  const doc = await db.collection(EVENTS_COL).doc(eventId).get();
  if (!doc.data) {
    return { ok: false, message: '赛事不存在' };
  }

  if (doc.data._openid !== openid) {
    return { ok: false, message: '无权操作此赛事' };
  }

  return { ok: true, event: doc.data };
}

// ========== createEvent ==========

async function createEvent(event, openid) {
  const { clanTag, title, description, season, maxPlayers, leaguePreference } = event;

  if (!clanTag) return { ok: false, message: '请输入部落标签' };
  if (!title) return { ok: false, message: '请输入赛事名称' };
  if (!season) return { ok: false, message: '请输入赛季' };

  let formattedClanTag = clanTag.trim();
  if (!formattedClanTag.startsWith('#')) formattedClanTag = '#' + formattedClanTag;

  // 校验首领/副首领权限
  const permResult = await checkClanPermission(openid, formattedClanTag);
  if (!permResult.ok) return permResult;

  // 可选：验证部落存在
  const encoded = encodeTag(formattedClanTag);
  const clanRes = await clashRequest(`/clans/${encoded}`);
  const clanName = (clanRes.ok && clanRes.data) ? clanRes.data.name : '';

  const now = db.serverDate();
  const record = {
    _openid: openid,
    clanTag: formattedClanTag,
    clanName: clanName,
    title: title.trim(),
    description: (description || '').trim(),
    season: season.trim(),
    status: 'open',
    maxPlayers: maxPlayers || 50,
    leaguePreference: leaguePreference || 'both',
    createdAt: now,
    updatedAt: now
  };

  const result = await db.collection(EVENTS_COL).add({ data: record });
  return { ok: true, id: result._id, event: record };
}

// ========== updateEvent ==========

async function updateEvent(event, openid) {
  const { eventId, title, description, maxPlayers, leaguePreference } = event;

  const check = await getEventAndCheckOwner(eventId, openid);
  if (!check.ok) return check;

  const updateData = { updatedAt: db.serverDate() };
  if (title !== undefined) updateData.title = title.trim();
  if (description !== undefined) updateData.description = description.trim();
  if (maxPlayers !== undefined) updateData.maxPlayers = maxPlayers;
  if (leaguePreference !== undefined) updateData.leaguePreference = leaguePreference;

  await db.collection(EVENTS_COL).doc(eventId).update({ data: updateData });
  return { ok: true };
}

// ========== setEventStatus ==========

const VALID_TRANSITIONS = {
  open: ['closed'],
  closed: ['open', 'archived'],
  archived: []
};

async function setEventStatus(event, openid, targetStatus) {
  const { eventId } = event;

  const check = await getEventAndCheckOwner(eventId, openid);
  if (!check.ok) return check;

  const currentStatus = check.event.status;
  const allowed = VALID_TRANSITIONS[currentStatus] || [];

  if (!allowed.includes(targetStatus)) {
    return { ok: false, message: `无法从"${currentStatus}"转为"${targetStatus}"` };
  }

  await db.collection(EVENTS_COL).doc(eventId).update({
    data: { status: targetStatus, updatedAt: db.serverDate() }
  });

  return { ok: true, status: targetStatus };
}

// ========== listOpenEvents ==========

async function listOpenEvents(event) {
  const { clanTag } = event;
  const query = { status: 'open' };

  if (clanTag) {
    let formattedClanTag = clanTag.trim();
    if (!formattedClanTag.startsWith('#')) formattedClanTag = '#' + formattedClanTag;
    query.clanTag = formattedClanTag;
  }

  const result = await db.collection(EVENTS_COL)
    .where(query)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();

  return { ok: true, events: result.data || [] };
}

// ========== getEvent ==========

async function getEvent(event) {
  const { eventId } = event;
  if (!eventId) return { ok: false, message: '缺少赛事 ID' };

  const doc = await db.collection(EVENTS_COL).doc(eventId).get();
  if (!doc.data) {
    return { ok: false, message: '赛事不存在' };
  }

  return { ok: true, event: doc.data };
}

// ========== listMyManagedEvents ==========

async function listMyManagedEvents(openid) {
  const result = await db.collection(EVENTS_COL)
    .where({ _openid: openid })
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();

  return { ok: true, events: result.data || [] };
}

// ========== listEventSignups ==========

async function listEventSignups(event, openid) {
  const { eventId } = event;

  const check = await getEventAndCheckOwner(eventId, openid);
  if (!check.ok) return check;

  const result = await db.collection(SIGNUPS_COL)
    .where({ eventId: eventId })
    .orderBy('townHallLevel', 'desc')
    .orderBy('heroTotalLevel', 'desc')
    .limit(200)
    .get();

  return { ok: true, signups: result.data || [] };
}

// ========== reviewSignup ==========

async function reviewSignup(event, openid) {
  const { signupId, adminReviewStatus, assignedMode } = event;

  if (!signupId) return { ok: false, message: '缺少报名记录 ID' };

  // 获取报名记录
  const signupDoc = await db.collection(SIGNUPS_COL).doc(signupId).get();
  if (!signupDoc.data) {
    return { ok: false, message: '报名记录不存在' };
  }

  const signup = signupDoc.data;

  // 校验赛事 owner
  if (!signup.eventId) {
    return { ok: false, message: '该报名记录不属于任何赛事' };
  }

  const eventCheck = await getEventAndCheckOwner(signup.eventId, openid);
  if (!eventCheck.ok) return eventCheck;

  // 更新审核状态
  const updateData = { updatedAt: db.serverDate() };
  if (adminReviewStatus !== undefined) {
    if (!['approved', 'rejected', 'pending'].includes(adminReviewStatus)) {
      return { ok: false, message: '无效的审核状态' };
    }
    updateData.adminReviewStatus = adminReviewStatus;
  }
  if (assignedMode !== undefined) {
    updateData.assignedMode = assignedMode;
  }

  await db.collection(SIGNUPS_COL).doc(signupId).update({ data: updateData });
  return { ok: true };
}
