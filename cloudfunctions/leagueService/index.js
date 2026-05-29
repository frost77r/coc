// leagueService 云函数
// CWL 赛事管理：月度联赛开启、报名、状态流转

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const EVENTS_COL = 'cwl_events';
const PLAYER_COL = 'coc_player_bindings';
const CLAN_COL = 'coc_clan_bindings';
const SIGNUPS_COL = 'cwl_signups';
const NOTE_COL = 'cwl_note_templates';
const GROUPS_COL = 'clan_groups';
const GROUP_MEMBERS_COL = 'clan_group_members';
const GROUP_CLANS_COL = 'clan_group_clans';

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      // 旧 action 兼容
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
      // 新 action：月度联赛
      case 'getLeagueSetupStatus': return await getLeagueSetupStatus(event, openid);
      case 'openMonthlyLeague': return await openMonthlyLeague(event, openid);
      case 'closeMonthlyLeague': return await closeMonthlyLeague(event, openid);
      case 'getOpenMonthlyLeague': return await getOpenMonthlyLeague(event);
      case 'verifyJoinAccess': return await verifyJoinAccess(event);
      case 'regenerateJoinCode': return await regenerateJoinCode(event, openid);
      case 'fetchClanForLeague': return await fetchClanForLeague(event);
      case 'getSignupEntryForPlayer': return await getSignupEntryForPlayer(event);
      case 'closeExpiredLeagueSignups': return await closeExpiredLeagueSignups();
      case 'getSuggestedLeagueSeason': return await getSuggestedLeagueSeason(event);
      case 'listNoteTemplates': return await listNoteTemplates(openid);
      case 'saveNoteTemplate': return await saveNoteTemplate(event, openid);
      case 'deleteNoteTemplate': return await deleteNoteTemplate(event, openid);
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
 * 获取赛事并校验 owner（创建人或部落首领/副首领）
 */
async function getEventAndCheckOwner(eventId, openid) {
  if (!eventId) return { ok: false, message: '缺少赛事 ID' };

  const doc = await db.collection(EVENTS_COL).doc(eventId).get();
  if (!doc.data) {
    return { ok: false, message: '赛事不存在' };
  }

  if (doc.data._openid === openid) {
    return { ok: true, event: doc.data };
  }

  // monthly_cwl 类型：部落首领/副首领也可以操作
  if (doc.data.type === 'monthly_cwl' && doc.data.clanTags) {
    for (const tag of doc.data.clanTags) {
      const perm = await checkClanPermission(openid, tag);
      if (perm.ok) return { ok: true, event: doc.data };
    }
  }

  return { ok: false, message: '无权操作此赛事' };
}

// ========== 部落组权限 ==========

async function getGroupMember(groupId, openid) {
  try {
    const res = await db.collection(GROUP_MEMBERS_COL).where({
      groupId,
      _openid: openid,
      status: 'active'
    }).limit(1).get();
    return res.data && res.data.length > 0 ? res.data[0] : null;
  } catch (e) {
    console.warn('getGroupMember 异常:', e.message);
    return null;
  }
}

async function requireGroupAdmin(groupId, openid) {
  const member = await getGroupMember(groupId, openid);
  if (!member) {
    return { ok: false, message: '你不是该部落组成员' };
  }
  if (member.role !== 'leader' && member.role !== 'deputy') {
    return { ok: false, message: '仅首领或副手可操作' };
  }
  return { ok: true, member };
}

async function getUserGroupIds(openid) {
  try {
    const res = await db.collection(GROUP_MEMBERS_COL).where({
      _openid: openid,
      status: 'active'
    }).get();
    return (res.data || []).map(m => m.groupId);
  } catch (e) {
    console.warn('getUserGroupIds 异常:', e.message);
    return [];
  }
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

  // 新逻辑：如果赛事有 groupId，校验用户是该组成员
  if (check.event && check.event.groupId) {
    const memberCheck = await requireGroupAdmin(check.event.groupId, openid);
    if (!memberCheck.ok) return memberCheck;
  }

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

// ========== 报名码工具 ==========

function generateJoinCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function generateJoinToken() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let token = '';
  for (let i = 0; i < 24; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

// ========== getManageableClans ==========

async function getManageableClans(openid) {
  try {
    const bindings = await db.collection(PLAYER_COL).where({
      _openid: openid,
      verified: true,
      role: _.in(['leader', 'coLeader'])
    }).get();

    if (!bindings.data || bindings.data.length === 0) return [];

    const clanMap = {};
    bindings.data.forEach(b => {
      if (b.clanTag && !clanMap[b.clanTag]) {
        clanMap[b.clanTag] = {
          clanTag: b.clanTag,
          clanName: b.clanName || '',
          clanLevel: b.clanLevel || 0,
          warLeagueName: b.warLeagueName || '',
          badgeUrl: b.badgeUrl || '',
          role: b.role || ''
        };
      }
    });

    const clanTags = Object.keys(clanMap);
    if (clanTags.length === 0) return [];

    // 从 coc_clan_bindings 补全信息
    try {
      const clanBindings = await db.collection(CLAN_COL).where({
        _openid: openid,
        clanTag: _.in(clanTags)
      }).get();

      if (clanBindings.data) {
        clanBindings.data.forEach(cb => {
          const existing = clanMap[cb.clanTag];
          if (existing) {
            if (!existing.clanName && cb.clanName) existing.clanName = cb.clanName;
            if (!existing.clanLevel && cb.clanLevel) existing.clanLevel = cb.clanLevel;
            if (!existing.badgeUrl && cb.badgeUrl) existing.badgeUrl = cb.badgeUrl;
            if (!existing.warLeagueName && cb.warLeagueName) existing.warLeagueName = cb.warLeagueName;
          }
        });
      }
    } catch (e) {
      console.warn('补全部落信息降级:', e.message);
    }

    // 对缺少段位的部落尝试从 API 获取
    const results = Object.values(clanMap);
    for (const clan of results) {
      if (!clan.warLeagueName || !clan.clanName) {
        try {
          const encoded = encodeTag(clan.clanTag);
          const clanRes = await clashRequest(`/clans/${encoded}`);
          if (clanRes.ok && clanRes.data) {
            if (!clan.clanName) clan.clanName = clanRes.data.name || '';
            if (!clan.clanLevel) clan.clanLevel = clanRes.data.clanLevel || 0;
            if (!clan.warLeagueName && clanRes.data.warLeague) {
              clan.warLeagueName = clanRes.data.warLeague.name || '';
            }
            if (!clan.badgeUrl && clanRes.data.badgeUrls) {
              clan.badgeUrl = clanRes.data.badgeUrls.small || clanRes.data.badgeUrls.medium || '';
            }
          }
        } catch (e) {
          console.warn('获取部落信息失败:', clan.clanTag, e.message);
        }
      }
    }

    return results;
  } catch (e) {
    console.error('getManageableClans 异常:', e);
    return [];
  }
}

// ========== getLeagueSetupStatus ==========

function getCurrentSeason() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return y + '-' + m;
}

// 默认报名截止：本月2日18:00（本地时间）
function getDefaultSignupDeadline(season) {
  const [y, m] = (season || getCurrentSeason()).split('-').map(Number);
  const deadline = new Date(y, m - 1, 2, 18, 0, 0); // 月份从0开始
  return deadline.toISOString();
}

function formatSeason(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function parseSeasonToDate(season) {
  if (!season || !/^\d{4}-\d{2}$/.test(season)) return null;
  const [y, m] = season.split('-').map(Number);
  return new Date(y, m - 1, 1, 12, 0, 0);
}

// ========== getSuggestedLeagueSeason ==========

async function getSuggestedLeagueSeason(event) {
  const clanTags = Array.isArray(event.clanTags) ? event.clanTags : [];
  const now = new Date();

  const currentSeason = formatSeason(now);
  let suggestedDate = new Date(now.getFullYear(), now.getMonth(), 1, 12, 0, 0);
  let reason = 'dateWindow';
  let leagueGroupDetected = false;

  // 规则 1：如果当前日期大于当月 10 号，默认建议下月
  if (now.getDate() > 10) {
    suggestedDate = addMonths(suggestedDate, 1);
  }

  // 规则 2：查最新 cwl_events（不限 openid，看全局最新）
  let latestEvent = null;
  try {
    const eventRes = await db.collection(EVENTS_COL)
      .where({ type: 'monthly_cwl' })
      .orderBy('season', 'desc')
      .limit(1)
      .get();
    latestEvent = eventRes.data && eventRes.data[0] ? eventRes.data[0] : null;
  } catch (e) {
    console.warn('getSuggestedLeagueSeason 查询事件降级:', e.message);
  }

  if (latestEvent && latestEvent.season) {
    const latestDate = parseSeasonToDate(latestEvent.season);
    if (latestDate) {
      const latestSeason = latestEvent.season;
      const currentSuggestedSeason = formatSeason(suggestedDate);

      if (latestSeason >= currentSuggestedSeason && ['closed', 'archived'].includes(latestEvent.status)) {
        suggestedDate = addMonths(latestDate, 1);
        reason = 'latestEventEnded';
      }

      if (latestEvent.status === 'open') {
        suggestedDate = latestDate;
        reason = 'openEventExists';
      }
    }
  }

  // 规则 3：用 currentwar/leaguegroup 辅助判断
  for (const tag of clanTags) {
    try {
      const formatted = tag.startsWith('#') ? tag : '#' + tag;
      const encoded = encodeTag(formatted);
      const cwlRes = await clashRequest('/clans/' + encoded + '/currentwar/leaguegroup');
      if (cwlRes.ok && cwlRes.data && cwlRes.data.season && cwlRes.data.rounds && cwlRes.data.rounds.length > 0) {
        leagueGroupDetected = true;
        const apiSeason = cwlRes.data.season;
        if (/^\d{4}-\d{2}$/.test(apiSeason)) {
          const apiDate = parseSeasonToDate(apiSeason);
          const currentSuggested = formatSeason(suggestedDate);
          if (apiDate && apiSeason >= currentSuggested) {
            suggestedDate = addMonths(apiDate, 1);
            reason = 'leagueGroupExists';
          }
        }
        break;
      }
    } catch (e) {
      console.warn('getSuggestedLeagueSeason leaguegroup 检测失败:', e.message);
    }
  }

  return {
    ok: true,
    suggestedSeason: formatSeason(suggestedDate),
    currentSeason,
    reason,
    latestEvent: latestEvent ? {
      _id: latestEvent._id,
      title: latestEvent.title,
      season: latestEvent.season,
      status: latestEvent.status
    } : null,
    leagueGroupDetected
  };
}

async function getLeagueSetupStatus(event, openid) {
  let season = event.season || getCurrentSeason();
  const { groupId } = event;

  let myGroups = [];
  let currentGroup = null;
  let myGroupRole = '';
  let canManage = false;
  let manageableClans = [];

  if (groupId) {
    // 新逻辑：groupId 必须校验成员身份
    const member = await getGroupMember(groupId, openid);
    if (!member) {
      return { ok: false, message: '你不是该部落组成员' };
    }

    myGroupRole = member.role;
    canManage = member.role === 'leader' || member.role === 'deputy';

    // 获取部落组信息
    try {
      const groupDoc = await db.collection(GROUPS_COL).doc(groupId).get();
      if (!groupDoc.data || groupDoc.data.status !== 'active') {
        return { ok: false, message: '部落组不存在或已停用' };
      }
      currentGroup = { groupId, name: groupDoc.data.name || '' };
    } catch (e) {
      return { ok: false, message: '部落组不存在' };
    }

    // 获取用户所有部落组列表
    const groupIds = await getUserGroupIds(openid);
    if (groupIds.length > 0) {
      try {
        const groupRes = await db.collection(GROUPS_COL).where({
          _id: _.in(groupIds), status: 'active'
        }).get();
        myGroups = (groupRes.data || []).map(g => ({ groupId: g._id, name: g.name }));
      } catch (e) {}
    }
  } else {
    // 旧逻辑兼容：获取用户的部落组列表
    const groupIds = await getUserGroupIds(openid);

    if (groupIds.length > 0) {
      try {
        const groupRes = await db.collection(GROUPS_COL).where({
          _id: _.in(groupIds), status: 'active'
        }).get();
        myGroups = (groupRes.data || []).map(g => ({ groupId: g._id, name: g.name }));
      } catch (e) {}

      const targetGroupId = myGroups.length === 1 ? myGroups[0].groupId : '';
      if (targetGroupId) {
        currentGroup = myGroups.find(g => g.groupId === targetGroupId) || null;
        const member = await getGroupMember(targetGroupId, openid);
        if (member) {
          myGroupRole = member.role;
          canManage = member.role === 'leader' || member.role === 'deputy';
        }
      }
    }

    // 旧逻辑兼容：如果没有部落组，用旧权限
    if (!canManage) {
      manageableClans = await getManageableClans(openid);
      if (manageableClans.length > 0) {
        canManage = true;
      }
    }
  }

  // 查找当前部落组下的 open monthly_cwl
  let currentEvent = null;
  const targetGroupId = groupId || (currentGroup ? currentGroup.groupId : '');

  if (targetGroupId) {
    try {
      const evtRes = await db.collection(EVENTS_COL).where({
        groupId: targetGroupId,
        type: 'monthly_cwl',
        status: 'open'
      }).limit(20).get();
      const events = evtRes.data || [];
      events.sort((a, b) => {
        const at = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const bt = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return bt - at;
      });
      if (events.length > 0) currentEvent = events[0];
    } catch (e) {
      console.warn('查询部落组 open 联赛失败:', e.message);
    }
  } else {
    // 旧逻辑兼容：只查有 groupId 的事件，避免旧无 groupId 数据干扰
    try {
      const ownRes = await db.collection(EVENTS_COL).where({
        _openid: openid,
        type: 'monthly_cwl',
        status: 'open',
        groupId: _.exists(true)
      }).limit(20).get();
      const events = ownRes.data || [];
      events.sort((a, b) => {
        const at = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const bt = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return bt - at;
      });
      if (events.length > 0) currentEvent = events[0];
    } catch (e) {
      console.warn('查询当前用户 open 联赛失败:', e.message);
    }
  }

  // 如果找到了 currentEvent，season 跟随 currentEvent
  if (currentEvent && currentEvent.season) {
    season = currentEvent.season;
  }

  // 常用备注
  let noteTemplates = [];
  try {
    const ntRes = await db.collection(NOTE_COL).where({
      _openid: openid
    }).orderBy('createdAt', 'desc').limit(20).get();
    noteTemplates = ntRes.data || [];
  } catch (e) {
    console.warn('查询备注模板降级:', e.message);
  }

  return {
    ok: true,
    season,
    canManage,
    manageableClans,
    currentEvent,
    noteTemplates,
    myGroups,
    currentGroup,
    myGroupRole
  };
}

// ========== openMonthlyLeague ==========

async function openMonthlyLeague(event, openid) {
  const { eventId, groupId, season: inputSeason, title, description, clanTags, clans: inputClans, saveAsTemplate, templateTitle, signupDeadline } = event;
  const season = inputSeason || getCurrentSeason();

  if (!title || !title.trim()) return { ok: false, message: '请输入联赛名称' };
  if (!signupDeadline) {
    return { ok: false, message: '请选择报名截止时间' };
  }
  const deadlineDate = new Date(signupDeadline);
  if (isNaN(deadlineDate.getTime())) {
    return { ok: false, message: '报名截止时间格式不正确' };
  }
  if (deadlineDate <= new Date()) {
    return { ok: false, message: '报名截止时间必须在未来' };
  }

  // 新逻辑：部落组权限校验
  let resolvedGroupId = groupId || '';
  let groupName = '';
  let groupMemberRole = '';
  let manageableClans = [];

  if (resolvedGroupId) {
    const adminCheck = await requireGroupAdmin(resolvedGroupId, openid);
    if (!adminCheck.ok) return adminCheck;
    groupMemberRole = adminCheck.member.role;

    // 获取部落组名称
    try {
      const groupDoc = await db.collection(GROUPS_COL).doc(resolvedGroupId).get();
      groupName = groupDoc.data ? groupDoc.data.name || '' : '';
    } catch (e) {}
  } else {
    // 旧逻辑兼容：校验权限至少有一个可管理部落
    manageableClans = await getManageableClans(openid);
    if (manageableClans.length === 0) {
      return { ok: false, message: '你没有可管理的部落，请先创建或加入部落组' };
    }
  }

  // 兼容旧逻辑：如果前端仍传 clans/clanTags，则保存；当前新流程默认 clans=[]、clanTags=[]
  let clans = [];
  const safeClanTags = Array.isArray(clanTags) ? clanTags : [];
  const safeInputClans = Array.isArray(inputClans) ? inputClans : [];

  if (safeInputClans.length > 0) {
    clans = safeInputClans.map(c => {
      const formatted = (c.clanTag || '').startsWith('#') ? c.clanTag : '#' + (c.clanTag || '');
      return {
        clanTag: formatted,
        clanName: c.clanName || '',
        warLeagueName: c.warLeagueName || '',
        badgeUrl: c.badgeUrl || '',
        clanLevel: c.clanLevel || 0,
        role: c.role || '',
        source: c.source || 'manual'
      };
    });
  } else if (safeClanTags.length > 0) {
    // 旧逻辑：从 manageableClans 构建
    try {
      const manageableClans = await getManageableClans(openid);
      const clanMap = {};
      manageableClans.forEach(c => { clanMap[c.clanTag] = c; });
      clans = safeClanTags.map(tag => {
        const formatted = tag.startsWith('#') ? tag : '#' + tag;
        const info = clanMap[formatted] || {};
        return {
          clanTag: formatted,
          clanName: info.clanName || '',
          warLeagueName: info.warLeagueName || '',
          badgeUrl: info.badgeUrl || '',
          clanLevel: info.clanLevel || 0,
          role: info.role || ''
        };
      });
    } catch (e) {}
  }

  const formattedClanTags = safeClanTags.map(t => t.startsWith('#') ? t : '#' + t);
  const now = db.serverDate();

  // 查找已有的 monthly_cwl open 事件
  let existingEvent = null;
  try {
    if (eventId) {
      const doc = await db.collection(EVENTS_COL).doc(eventId).get();
      if (doc.data && doc.data.status === 'open') {
        // 校验 eventId 对应的 groupId 是否匹配
        if (resolvedGroupId && doc.data.groupId && doc.data.groupId !== resolvedGroupId) {
          return { ok: false, message: '联赛不属于当前部落组' };
        }
        existingEvent = doc.data;
      }
    } else if (resolvedGroupId) {
      // 按 groupId 查找已开启的联赛
      const existing = await db.collection(EVENTS_COL).where({
        groupId: resolvedGroupId,
        type: 'monthly_cwl',
        status: 'open'
      }).limit(1).get();
      if (existing.data && existing.data.length > 0) {
        existingEvent = existing.data[0];
      }
    } else {
      // 旧逻辑兼容：只查有 groupId 的事件
      const existing = await db.collection(EVENTS_COL).where({
        _openid: openid,
        type: 'monthly_cwl',
        status: 'open',
        groupId: _.exists(true)
      }).limit(1).get();
      if (existing.data && existing.data.length > 0) {
        existingEvent = existing.data[0];
      }
    }
  } catch (e) {
    console.warn('查询已有联赛事件降级:', e.message);
  }

  const record = {
    title: title.trim(),
    description: (description || '').trim(),
    season,
    type: 'monthly_cwl',
    status: 'open',
    clans,
    clanTags: formattedClanTags,
    signupDeadline: deadlineDate.toISOString(),
    updatedAt: now
  };

  // 部落组信息
  if (resolvedGroupId) {
    record.groupId = resolvedGroupId;
    record.groupName = groupName;
    record.createdByGroupRole = groupMemberRole;
  }

  // 报名码：新建时生成，更新时保留已有
  if (!existingEvent) {
    record.joinCode = generateJoinCode();
    record.joinToken = generateJoinToken();
  }

  let id;
  let created = false;
  let updated = false;

  if (existingEvent) {
    await db.collection(EVENTS_COL).doc(existingEvent._id).update({ data: record });
    id = existingEvent._id;
    updated = true;
  } else {
    record._openid = openid;
    record.createdByRole = resolvedGroupId
      ? (groupMemberRole || '')
      : (manageableClans[0] ? manageableClans[0].role : '');
    record.createdAt = now;
    const result = await db.collection(EVENTS_COL).add({ data: record });
    id = result._id;
    created = true;
  }

  // 保存常用备注
  if (saveAsTemplate && description && description.trim()) {
    try {
      await db.collection(NOTE_COL).add({
        data: {
          _openid: openid,
          title: (templateTitle || title.trim()).substring(0, 30),
          content: description.trim(),
          isDefault: false,
          createdAt: now,
          updatedAt: now
        }
      });
    } catch (e) {
      console.warn('保存备注模板失败:', e.message);
    }
  }

  const fullEvent = { ...record, _id: id };
  return { ok: true, id, event: fullEvent, created, updated };
}

// ========== closeMonthlyLeague ==========

async function closeMonthlyLeague(event, openid) {
  const { eventId } = event;
  if (!eventId) return { ok: false, message: '缺少联赛 ID' };

  const doc = await db.collection(EVENTS_COL).doc(eventId).get();
  if (!doc.data) return { ok: false, message: '联赛不存在' };

  const evt = doc.data;

  // 新逻辑：部落组权限校验
  if (evt.groupId) {
    const adminCheck = await requireGroupAdmin(evt.groupId, openid);
    if (!adminCheck.ok) return adminCheck;
  } else {
    // 旧逻辑兼容：创建人或部落首领/副首领可关闭
    if (evt._openid !== openid) {
      const clanTags = evt.clanTags || [];
      let hasPermission = false;
      for (const tag of clanTags) {
        const perm = await checkClanPermission(openid, tag);
        if (perm.ok) { hasPermission = true; break; }
      }
      if (!hasPermission) return { ok: false, message: '无权关闭此联赛' };
    }
  }

  await db.collection(EVENTS_COL).doc(eventId).update({
    data: {
      status: 'closed',
      closedAt: db.serverDate(),
      closedBy: openid,
      updatedAt: db.serverDate()
    }
  });
  return { ok: true };
}

// ========== getOpenMonthlyLeague ==========

async function getOpenMonthlyLeague(event) {
  const { clanTag } = event;
  const query = { status: 'open', type: 'monthly_cwl' };

  if (clanTag) {
    const formatted = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
    query.clanTags = _.in([formatted]);
  }

  const result = await db.collection(EVENTS_COL)
    .where(query)
    .orderBy('createdAt', 'desc')
    .limit(1)
    .get();

  return { ok: true, event: (result.data && result.data[0]) || null };
}

// ========== listNoteTemplates ==========

async function listNoteTemplates(openid) {
  const result = await db.collection(NOTE_COL)
    .where({ _openid: openid })
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get();
  return { ok: true, templates: result.data || [] };
}

// ========== saveNoteTemplate ==========

async function saveNoteTemplate(event, openid) {
  const { title, content } = event;
  if (!content || !content.trim()) return { ok: false, message: '备注内容不能为空' };

  const now = db.serverDate();
  const record = {
    _openid: openid,
    title: (title || '常用备注').substring(0, 30),
    content: content.trim(),
    isDefault: false,
    createdAt: now,
    updatedAt: now
  };
  const result = await db.collection(NOTE_COL).add({ data: record });
  return { ok: true, id: result._id, template: { ...record, _id: result._id } };
}

// ========== deleteNoteTemplate ==========

async function deleteNoteTemplate(event, openid) {
  const { templateId } = event;
  if (!templateId) return { ok: false, message: '缺少模板 ID' };

  const doc = await db.collection(NOTE_COL).doc(templateId).get();
  if (!doc.data || doc.data._openid !== openid) {
    return { ok: false, message: '无权删除此模板' };
  }

  await db.collection(NOTE_COL).doc(templateId).remove();
  return { ok: true };
}

// ========== verifyJoinAccess ==========
// 通过 joinToken 或 joinCode 验证报名入口，返回安全的赛事字段

async function verifyJoinAccess(event) {
  const { joinToken, joinCode, eventId } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  let evt = null;

  if (eventId) {
    // 直接通过 eventId 获取
    try {
      const doc = await db.collection(EVENTS_COL).doc(eventId).get();
      if (doc.data && doc.data.status === 'open' && doc.data.type === 'monthly_cwl') {
        evt = doc.data;
      }
    } catch (e) {
      // eventId 无效
    }
  }

  if (!evt && joinToken) {
    try {
      const res = await db.collection(EVENTS_COL).where({
        joinToken: joinToken,
        status: 'open',
        type: 'monthly_cwl'
      }).limit(1).get();
      if (res.data && res.data.length > 0) evt = res.data[0];
    } catch (e) {
      console.warn('verifyJoinAccess joinToken 查询失败:', e.message);
    }
  }

  if (!evt && joinCode) {
    try {
      const res = await db.collection(EVENTS_COL).where({
        joinCode: joinCode.toUpperCase(),
        status: 'open',
        type: 'monthly_cwl'
      }).limit(1).get();
      if (res.data && res.data.length > 0) evt = res.data[0];
    } catch (e) {
      console.warn('verifyJoinAccess joinCode 查询失败:', e.message);
    }
  }

  if (!evt) {
    return { ok: false, message: '报名入口无效或已关闭' };
  }

  // 检查报名截止时间
  if (evt.signupDeadline) {
    const deadline = new Date(evt.signupDeadline);
    if (!isNaN(deadline.getTime()) && new Date() > deadline) {
      return { ok: false, message: '报名已截止' };
    }
  }

  // 校验 groupId 成员身份
  if (evt.groupId && openid) {
    const member = await getGroupMember(evt.groupId, openid);
    if (!member) {
      return { ok: false, message: '你不是该部落组成员，无法报名' };
    }
  }

  return {
    ok: true,
    event: {
      _id: evt._id,
      title: evt.title,
      season: evt.season,
      description: evt.description,
      clans: evt.clans || [],
      clanTags: evt.clanTags || [],
      status: evt.status,
      joinCode: evt.joinCode || '',
      signupDeadline: evt.signupDeadline || ''
    }
  };
}

// ========== regenerateJoinCode ==========
// 首领/副首领重新生成报名码

async function regenerateJoinCode(event, openid) {
  const { eventId } = event;
  if (!eventId) return { ok: false, message: '缺少赛事 ID' };

  const check = await getEventAndCheckOwner(eventId, openid);
  if (!check.ok) return check;

  const newCode = generateJoinCode();
  const newToken = generateJoinToken();

  await db.collection(EVENTS_COL).doc(eventId).update({
    data: {
      joinCode: newCode,
      joinToken: newToken,
      updatedAt: db.serverDate()
    }
  });

  return { ok: true, joinCode: newCode, joinToken: newToken };
}

// ========== fetchClanForLeague ==========
// 手动添加部落：通过标签查询部落信息

async function fetchClanForLeague(event) {
  let { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请输入部落标签' };
  clanTag = clanTag.trim();
  if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;

  const encoded = encodeTag(clanTag);
  const clanRes = await clashRequest(`/clans/${encoded}`);
  if (!clanRes.ok) {
    return {
      ok: false,
      message: clanRes.message || '获取部落信息失败，请检查标签'
    };
  }

  const clan = clanRes.data || {};
  return {
    ok: true,
    clan: {
      clanTag: clan.tag || clanTag,
      clanName: clan.name || '',
      clanLevel: clan.clanLevel || 0,
      warLeagueName: clan.warLeague ? clan.warLeague.name || '' : '',
      badgeUrl: clan.badgeUrls ? (clan.badgeUrls.small || clan.badgeUrls.medium || '') : '',
      role: '',
      source: 'manual',
      sourceText: '手动添加'
    }
  };
}

// ========== getSignupEntryForPlayer ==========
// 村庄页联赛报名入口：根据玩家当前部落查询可报名的联赛事件
// 返回：{ ok, visible, entry, reason }

async function getSignupEntryForPlayer(event) {
  const { playerTag } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  // 新逻辑：只返回当前用户所属部落组中的 open 联赛
  const userGroupIds = await getUserGroupIds(openid);

  let evt = null;

  if (userGroupIds.length > 0) {
    // 查用户所属部落组的 open monthly_cwl
    try {
      const res = await db.collection(EVENTS_COL).where({
        status: 'open',
        type: 'monthly_cwl',
        groupId: _.in(userGroupIds)
      }).limit(20).get();
      // 只保留有 groupId 且匹配的事件，过滤掉旧无 groupId 数据
      const events = (res.data || []).filter(e => e.groupId && userGroupIds.includes(e.groupId));
      events.sort((a, b) => {
        const at = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const bt = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return bt - at;
      });
      evt = events[0] || null;
    } catch (e) {
      console.warn('getSignupEntryForPlayer 查询部落组事件失败:', e.message);
    }
  }

  // 如果用户不属于任何部落组，返回不可见
  if (userGroupIds.length === 0) {
    return { ok: true, visible: false, entry: null, reason: 'noGroup' };
  }

  if (!evt) return { ok: true, visible: false, entry: null, reason: 'noEvent' };

  // 截止时间判断
  if (evt.signupDeadline) {
    const deadline = new Date(evt.signupDeadline);
    if (!isNaN(deadline.getTime()) && new Date() > deadline) {
      return { ok: true, visible: false, entry: null, reason: 'deadlinePassed' };
    }
  }

  // 旧逻辑：CWL 联赛已开始检测（调用 Clash API currentwar/leaguegroup）。
  // 当前流程已改为固定报名意向，是否能报名只看 event.status=open 和 signupDeadline。
  // 因此不再调用 API 检测 CWL 状态。

  // 查当前账号是否已报名
  let alreadySignedUp = false;
  if (playerTag) {
    let formattedPlayerTag = String(playerTag).trim();
    if (formattedPlayerTag && !formattedPlayerTag.startsWith('#')) {
      formattedPlayerTag = '#' + formattedPlayerTag;
    }
    if (formattedPlayerTag) {
      formattedPlayerTag = formattedPlayerTag.toUpperCase();
      try {
        const signupRes = await db.collection(SIGNUPS_COL).where({
          eventId: evt._id,
          playerTag: formattedPlayerTag
        }).limit(1).get();
        alreadySignedUp = !!(signupRes.data && signupRes.data.length > 0);
      } catch (e) {
        console.warn('查询报名状态降级:', e.message);
      }
    }
  }

  return {
    ok: true,
    visible: true,
    entry: {
      eventId: evt._id,
      title: evt.title,
      season: evt.season,
      joinCode: evt.joinCode || '',
      joinToken: evt.joinToken || '',
      signupDeadline: evt.signupDeadline || '',
      alreadySignedUp,
      buttonText: alreadySignedUp ? '修改报名' : '立即报名'
    }
  };
}

// ========== closeExpiredLeagueSignups ==========
// 关闭报名截止的联赛事件（status 仍为 open 但 signupDeadline 已过）
// 可由定时触发器调用

async function closeExpiredLeagueSignups() {
  const now = new Date();
  let closedCount = 0;

  try {
    // 查找所有 open 的 monthly_cwl 事件
    const res = await db.collection(EVENTS_COL).where({
      status: 'open',
      type: 'monthly_cwl'
    }).limit(100).get();

    const events = res.data || [];
    for (const evt of events) {
      if (evt.signupDeadline) {
        const deadline = new Date(evt.signupDeadline);
        if (!isNaN(deadline.getTime()) && now > deadline) {
          // CWL 已开始检测：如果 API 返回有 rounds，则关闭
          let shouldClose = false;
          if (evt.clanTags && evt.clanTags.length > 0) {
            try {
              const encoded = encodeTag(evt.clanTags[0]);
              const cwlRes = await clashRequest(`/clans/${encoded}/currentwar/leaguegroup`);
              if (cwlRes.ok && cwlRes.data && cwlRes.data.rounds && cwlRes.data.rounds.length > 0) {
                shouldClose = true;
              }
            } catch (e) {
              // API 失败时不自动关闭，避免误关
              console.warn('CWL 检测失败:', evt.clanTags[0], e.message);
            }
          }
          if (shouldClose) {
            await db.collection(EVENTS_COL).doc(evt._id).update({
              data: { status: 'closed', updatedAt: db.serverDate() }
            });
            closedCount++;
          }
        }
      }
    }
  } catch (e) {
    console.error('closeExpiredLeagueSignups 异常:', e);
    return { ok: false, message: '处理失败' };
  }

  return { ok: true, closedCount };
}
