// groupService 云函数
// 部落组管理：创建、成员、部落、权限、邀请、个人资料

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const GROUPS_COL = 'clan_groups';
const MEMBERS_COL = 'clan_group_members';
const CLANS_COL = 'clan_group_clans';
const INVITES_COL = 'clan_group_invites';
const REQUESTS_COL = 'clan_group_join_requests';
const PLAYER_COL = 'coc_player_bindings';

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'createGroup': return await createGroup(event, openid);
      case 'listMyGroups': return await listMyGroups(openid);
      case 'getGroupDetail': return await getGroupDetail(event, openid);
      case 'addGroupMember': return await addGroupMember(event, openid);
      case 'updateMemberRole': return await updateMemberRole(event, openid);
      case 'transferLeader': return await transferLeader(event, openid);
      case 'removeGroupMember': return await removeGroupMember(event, openid);
      case 'addGroupClan': return await addGroupClan(event, openid);
      case 'updateGroupClanType': return await updateGroupClanType(event, openid);
      case 'removeGroupClan': return await removeGroupClan(event, openid);
      // 邀请
      case 'createGroupInvite': return await createGroupInvite(event, openid);
      case 'getInviteInfo': return await getInviteInfo(event, openid);
      case 'acceptGroupInvite': return await acceptGroupInvite(event, openid);
      // 个人资料
      case 'updateMyGroupProfile': return await updateMyGroupProfile(event, openid);
      // 搜索加入
      case 'searchGroupByTag': return await searchGroupByTag(event, openid);
      case 'joinGroupByTag': return await joinGroupByTag(event, openid);
      case 'listJoinRequests': return await listJoinRequests(event, openid);
      case 'handleJoinRequest': return await handleJoinRequest(event, openid);
      case 'updateGroupJoinSettings': return await updateGroupJoinSettings(event, openid);
      // 退出
      case 'leaveGroup': return await leaveGroup(event, openid);
      // 编辑部落组信息
      case 'updateGroup': return await updateGroup(event, openid);
      case 'health': {
        return {
          ok: true,
          service: 'groupService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim()
        };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('groupService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== 公共工具 ==========

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
  return code;
}

function generateInviteToken() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let token = '';
  for (let i = 0; i < 24; i++) token += chars.charAt(Math.floor(Math.random() * chars.length));
  return token;
}

// ========== 公共权限函数 ==========

async function getGroupMember(groupId, openid) {
  try {
    const res = await db.collection(MEMBERS_COL).where({
      groupId, _openid: openid, status: 'active'
    }).limit(1).get();
    return res.data && res.data.length > 0 ? res.data[0] : null;
  } catch (e) {
    console.warn('getGroupMember 异常:', e.message);
    return null;
  }
}

function isGroupAdmin(role) { return role === 'leader' || role === 'deputy'; }
function isGroupLeader(role) { return role === 'leader'; }
function isGroupManager(role) { return ['leader', 'deputy', 'coLeader', 'admin'].includes(role); }

async function requireGroupMember(groupId, openid) {
  const member = await getGroupMember(groupId, openid);
  if (!member) return { ok: false, message: '你不是该部落组成员' };
  return { ok: true, member };
}

async function requireGroupAdmin(groupId, openid) {
  const member = await getGroupMember(groupId, openid);
  if (!member) return { ok: false, message: '你不是该部落组成员' };
  if (!isGroupAdmin(member.role)) return { ok: false, message: '仅首领或副手可操作' };
  return { ok: true, member };
}

async function getUserGroupIds(openid) {
  try {
    const res = await db.collection(MEMBERS_COL).where({
      _openid: openid, status: 'active'
    }).get();
    return (res.data || []).map(m => m.groupId);
  } catch (e) {
    console.warn('getUserGroupIds 异常:', e.message);
    return [];
  }
}

// ========== createGroup ==========

async function createGroup(event, openid) {
  const { name, description, mainClanTag, displayName, avatarUrl, playerTag: rawPlayerTag } = event;

  if (!name || !name.trim()) return { ok: false, message: '请输入部落组名称' };

  const now = db.serverDate();

  const groupRecord = {
    name: name.trim(),
    description: (description || '').trim(),
    ownerOpenid: openid,
    status: 'active',
    groupTag: '',
    joinApprovalRequired: true,
    createdAt: now,
    updatedAt: now
  };

  const groupResult = await db.collection(GROUPS_COL).add({ data: groupRecord });
  const groupId = groupResult._id;

  // 获取用户绑定信息作为 fallback
  let fallbackPlayerName = '';
  let fallbackPlayerTag = '';
  try {
    const bindings = await db.collection(PLAYER_COL).where({
      _openid: openid, isDefault: true
    }).limit(1).get();
    if (bindings.data && bindings.data.length > 0) {
      fallbackPlayerName = bindings.data[0].playerName || bindings.data[0].name || '';
      fallbackPlayerTag = bindings.data[0].playerTag || '';
    }
  } catch (e) {}

  let resolvedPlayerTag = (rawPlayerTag || '').trim();
  if (resolvedPlayerTag && !resolvedPlayerTag.startsWith('#')) resolvedPlayerTag = '#' + resolvedPlayerTag;
  if (resolvedPlayerTag) resolvedPlayerTag = resolvedPlayerTag.toUpperCase();

  // 如果传了 playerTag 但没有 playerName，尝试获取
  let resolvedPlayerName = fallbackPlayerName;
  if (resolvedPlayerTag && !resolvedPlayerName) {
    try {
      const encoded = encodeTag(resolvedPlayerTag);
      const playerRes = await clashRequest(`/players/${encoded}`);
      if (playerRes.ok && playerRes.data) resolvedPlayerName = playerRes.data.name || '';
    } catch (e) {}
  }

  // 创建者自动成为 leader
  await db.collection(MEMBERS_COL).add({
    data: {
      groupId,
      _openid: openid,
      displayName: displayName || fallbackPlayerName || '',
      avatarUrl: avatarUrl || '',
      playerTag: resolvedPlayerTag || fallbackPlayerTag,
      playerName: resolvedPlayerName,
      role: 'leader',
      status: 'active',
      invitedBy: openid,
      joinedAt: now,
      updatedAt: now
    }
  });

  // 如果传了 mainClanTag，添加为总部
  let resolvedGroupTag = '';
  if (mainClanTag) {
    let formattedTag = mainClanTag.trim();
    if (!formattedTag.startsWith('#')) formattedTag = '#' + formattedTag;
    formattedTag = formattedTag.toUpperCase();
    try {
      const encoded = encodeTag(formattedTag);
      const clanRes = await clashRequest(`/clans/${encoded}`);
      if (clanRes.ok && clanRes.data) {
        const clan = clanRes.data;
        const clanTag = clan.tag || formattedTag;
        await db.collection(CLANS_COL).add({
          data: {
            groupId,
            clanTag: clanTag,
            clanName: clan.name || '',
            clanLevel: clan.clanLevel || 0,
            badgeUrl: clan.badgeUrls ? (clan.badgeUrls.small || clan.badgeUrls.medium || '') : '',
            warLeagueName: clan.warLeague ? clan.warLeague.name || '' : '',
            type: 'main', status: 'active',
            addedBy: openid, createdAt: now, updatedAt: now
          }
        });
        resolvedGroupTag = clanTag;
      }
    } catch (e) {
      console.warn('创建时添加总部部落失败:', e.message);
    }
  }

  // 如果总部添加成功，同步 groupTag
  if (resolvedGroupTag) {
    try {
      await db.collection(GROUPS_COL).doc(groupId).update({
        data: { groupTag: resolvedGroupTag, updatedAt: now }
      });
      groupRecord.groupTag = resolvedGroupTag;
    } catch (e) {
      console.warn('同步 groupTag 失败:', e.message);
    }
  }

  return {
    ok: true, groupId,
    group: {
      ...groupRecord,
      _id: groupId,
      groupTag: groupRecord.groupTag || '',
      joinApprovalRequired: groupRecord.joinApprovalRequired !== false
    }
  };
}

// ========== listMyGroups ==========

async function listMyGroups(openid) {
  const memberRes = await db.collection(MEMBERS_COL).where({
    _openid: openid, status: 'active'
  }).get();

  const memberships = memberRes.data || [];
  if (memberships.length === 0) return { ok: true, groups: [] };

  const groupIds = memberships.map(m => m.groupId);
  const memberMap = {};
  memberships.forEach(m => { memberMap[m.groupId] = m; });

  const groupRes = await db.collection(GROUPS_COL).where({
    _id: _.in(groupIds), status: 'active'
  }).get();

  const groups = groupRes.data || [];
  const results = [];

  for (const group of groups) {
    const memberInfo = memberMap[group._id];
    if (!memberInfo) continue;

    let memberCount = 0;
    try {
      const countRes = await db.collection(MEMBERS_COL).where({
        groupId: group._id, status: 'active'
      }).count();
      memberCount = countRes.total || 0;
    } catch (e) {}

    let clanCount = 0;
    try {
      const clanCountRes = await db.collection(CLANS_COL).where({
        groupId: group._id, status: 'active'
      }).count();
      clanCount = clanCountRes.total || 0;
    } catch (e) {}

    let mainClan = null;
    try {
      const mainClanRes = await db.collection(CLANS_COL).where({
        groupId: group._id, type: 'main', status: 'active'
      }).limit(1).get();
      mainClan = mainClanRes.data && mainClanRes.data.length > 0 ? mainClanRes.data[0] : null;
    } catch (e) {}

    results.push({
      groupId: group._id,
      name: group.name,
      description: group.description,
      myRole: memberInfo.role,
      mainClan: mainClan ? { clanTag: mainClan.clanTag, clanName: mainClan.clanName, badgeUrl: mainClan.badgeUrl } : null,
      memberCount,
      clanCount,
      createdAt: group.createdAt
    });
  }

  return { ok: true, groups: results };
}

// ========== getGroupDetail ==========

async function getGroupDetail(event, openid) {
  const { groupId } = event;
  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  const memberCheck = await requireGroupMember(groupId, openid);
  if (!memberCheck.ok) return memberCheck;

  let group;
  try {
    const doc = await db.collection(GROUPS_COL).doc(groupId).get();
    group = doc.data;
  } catch (e) {
    return { ok: false, message: '部落组不存在' };
  }

  if (!group || group.status !== 'active') {
    return { ok: false, message: '部落组不存在或已禁用' };
  }

  // 获取成员列表（不使用 orderBy 避免索引问题）
  const membersRes = await db.collection(MEMBERS_COL).where({
    groupId, status: 'active'
  }).get();

  // 成员排序：leader > deputy > member，再按 joinedAt
  const roleOrder = { leader: 0, deputy: 1, member: 2 };
  const members = (membersRes.data || []).sort((a, b) => {
    const ra = roleOrder[a.role] || 9;
    const rb = roleOrder[b.role] || 9;
    if (ra !== rb) return ra - rb;
    return 0;
  });

  // 获取部落列表（不使用 orderBy 避免索引问题）
  const clansRes = await db.collection(CLANS_COL).where({
    groupId, status: 'active'
  }).get();

  // 部落排序：main 在前
  const clans = (clansRes.data || []).sort((a, b) => {
    if (a.type === 'main' && b.type !== 'main') return -1;
    if (a.type !== 'main' && b.type === 'main') return 1;
    return 0;
  });

  console.log('[getGroupDetail] groupId:', groupId, 'members:', members.length, 'clans:', clans.length);

  // 统计待审核申请数量（仅 leader/deputy）
  let pendingRequestCount = 0;
  if (memberCheck.member.role === 'leader' || memberCheck.member.role === 'deputy') {
    try {
      const prc = await db.collection(REQUESTS_COL).where({
        groupId, status: 'pending'
      }).count();
      pendingRequestCount = prc.total || 0;
    } catch (e) {}
  }

  return {
    ok: true,
    group: {
      _id: group._id, name: group.name, description: group.description,
      ownerOpenid: group.ownerOpenid, status: group.status, createdAt: group.createdAt,
      groupTag: group.groupTag || '',
      joinApprovalRequired: group.joinApprovalRequired !== false
    },
    myRole: memberCheck.member.role,
    members: await enrichMembersWithUserProfiles(members),
    clans,
    pendingRequestCount
  };
}

// ========== 批量获取用户资料合并到成员列表 ==========

const USER_COL = 'coc_users';
const DEFAULT_AVATAR = '';

async function enrichMembersWithUserProfiles(members) {
  if (!members || members.length === 0) return members;

  // 收集所有唯一 openid
  const openids = [];
  const openidSet = {};
  for (const m of members) {
    const oid = m._openid;
    if (oid && !openidSet[oid]) {
      openidSet[oid] = true;
      openids.push(oid);
    }
  }

  if (openids.length === 0) return members;

  // 批量查询用户资料（每次最多 20 条，分批）
  const userMap = {};
  for (let i = 0; i < openids.length; i += 20) {
    const batch = openids.slice(i, i + 20);
    try {
      const res = await db.collection(USER_COL).where({
        _openid: _.in(batch)
      }).get();
      for (const u of (res.data || [])) {
        userMap[u._openid] = u;
      }
    } catch (e) {
      console.warn('批量获取用户资料失败:', e.message);
    }
  }

  // 合并
  return members.map(function(m) {
    const user = userMap[m._openid] || {};
    const wxNickName = user.nickName || '';
    const wxAvatarUrl = user.avatarUrl || '';

    return Object.assign({}, m, {
      wxNickName: wxNickName,
      wxAvatarUrl: wxAvatarUrl,
      displayName: m.displayName || m.nickName || wxNickName || m.playerName || m.playerTag || '成员',
      avatarUrl: m.avatarUrl || wxAvatarUrl || DEFAULT_AVATAR
    });
  });
}

// ========== updateGroup ==========

async function updateGroup(event, openid) {
  const { groupId, name, description } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  // 权限校验：leader/deputy/coLeader/admin
  const member = await getGroupMember(groupId, openid);
  if (!member) return { ok: false, message: '你不是该部落组成员' };
  if (!isGroupManager(member.role)) {
    return { ok: false, message: '仅首领或副手可以修改部落组信息' };
  }

  const updateData = { updatedAt: db.serverDate() };
  if (name !== undefined) {
    const trimmed = String(name).trim();
    if (!trimmed) return { ok: false, message: '部落组名称不能为空' };
    updateData.name = trimmed;
  }
  if (description !== undefined) {
    updateData.description = String(description).trim();
  }

  try {
    await db.collection(GROUPS_COL).doc(groupId).update({ data: updateData });
    return { ok: true };
  } catch (e) {
    console.error('updateGroup 失败:', e);
    return { ok: false, message: '保存失败，请稍后重试' };
  }
}

// ========== addGroupMember (旧逻辑保留) ==========

async function addGroupMember(event, openid) {
  const { groupId, playerTag: rawPlayerTag, role } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!rawPlayerTag || !rawPlayerTag.trim()) return { ok: false, message: '请输入玩家标签' };

  const targetRole = role || 'member';
  if (!['deputy', 'member'].includes(targetRole)) return { ok: false, message: '角色只能是 deputy 或 member' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;
  if (myRole === 'deputy' && targetRole === 'deputy') {
    return { ok: false, message: '副手只能添加成员，不能添加副手' };
  }

  let formattedTag = rawPlayerTag.trim();
  if (!formattedTag.startsWith('#')) formattedTag = '#' + formattedTag;
  formattedTag = formattedTag.toUpperCase();

  let targetOpenid = '';
  let playerName = '';

  try {
    const bindingRes = await db.collection(PLAYER_COL).where({
      playerTag: formattedTag
    }).limit(1).get();
    if (bindingRes.data && bindingRes.data.length > 0) {
      targetOpenid = bindingRes.data[0]._openid;
      playerName = bindingRes.data[0].playerName || bindingRes.data[0].name || '';
    }
  } catch (e) {
    console.warn('查找玩家绑定失败:', e.message);
  }

  if (!targetOpenid) return { ok: false, message: '该玩家尚未使用小程序绑定账号，请先让玩家绑定' };

  const existing = await db.collection(MEMBERS_COL).where({
    groupId, _openid: targetOpenid, status: 'active'
  }).limit(1).get();

  if (existing.data && existing.data.length > 0) return { ok: false, message: '该玩家已是部落组成员' };

  if (!playerName) {
    try {
      const encoded = encodeTag(formattedTag);
      const playerRes = await clashRequest(`/players/${encoded}`);
      if (playerRes.ok && playerRes.data) playerName = playerRes.data.name || '';
    } catch (e) {}
  }

  const now = db.serverDate();
  const record = {
    groupId, _openid: targetOpenid,
    displayName: playerName || '',
    avatarUrl: '',
    playerTag: formattedTag, playerName,
    role: targetRole, status: 'active',
    invitedBy: openid, joinedAt: now, updatedAt: now
  };

  const result = await db.collection(MEMBERS_COL).add({ data: record });
  return { ok: true, memberId: result._id, member: { ...record, _id: result._id } };
}

// ========== updateMemberRole ==========

async function updateMemberRole(event, openid) {
  const { groupId, memberId, role } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!memberId) return { ok: false, message: '缺少成员 ID' };
  if (role === 'leader') return { ok: false, message: '不能通过此操作设置首领，请使用转让首领功能' };
  if (!['deputy', 'member'].includes(role)) return { ok: false, message: '无效的角色' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;

  let targetMember;
  try {
    const doc = await db.collection(MEMBERS_COL).doc(memberId).get();
    targetMember = doc.data;
  } catch (e) {
    return { ok: false, message: '成员不存在' };
  }

  if (!targetMember || targetMember.groupId !== groupId || targetMember.status !== 'active') {
    return { ok: false, message: '成员不存在' };
  }

  if (targetMember.role === 'leader') return { ok: false, message: '不能修改首领的权限' };
  if (myRole === 'deputy' && targetMember.role === 'deputy') return { ok: false, message: '副手不能修改其他副手的权限' };
  if (myRole === 'deputy' && targetMember.role === 'member' && role !== 'member') {
    return { ok: false, message: '副手不能提升成员为副手' };
  }

  await db.collection(MEMBERS_COL).doc(memberId).update({
    data: { role, updatedAt: db.serverDate() }
  });

  return { ok: true };
}

// ========== transferLeader ==========

async function transferLeader(event, openid) {
  const { groupId, targetMemberId } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!targetMemberId) return { ok: false, message: '缺少目标成员 ID' };

  const memberCheck = await requireGroupMember(groupId, openid);
  if (!memberCheck.ok) return memberCheck;
  if (!isGroupLeader(memberCheck.member.role)) return { ok: false, message: '只有首领可以转让首领' };

  let targetMember;
  try {
    const doc = await db.collection(MEMBERS_COL).doc(targetMemberId).get();
    targetMember = doc.data;
  } catch (e) {
    return { ok: false, message: '目标成员不存在' };
  }

  if (!targetMember || targetMember.groupId !== groupId || targetMember.status !== 'active') {
    return { ok: false, message: '目标成员不存在' };
  }
  if (targetMember.role !== 'deputy') return { ok: false, message: '只能将首领转让给副手' };

  const now = db.serverDate();
  await db.collection(MEMBERS_COL).doc(targetMemberId).update({ data: { role: 'leader', updatedAt: now } });
  await db.collection(MEMBERS_COL).doc(memberCheck.member._id).update({ data: { role: 'deputy', updatedAt: now } });
  await db.collection(GROUPS_COL).doc(groupId).update({ data: { ownerOpenid: targetMember._openid, updatedAt: now } });

  return { ok: true, message: '首领已转让' };
}

// ========== removeGroupMember ==========

async function removeGroupMember(event, openid) {
  const { groupId, memberId } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!memberId) return { ok: false, message: '缺少成员 ID' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;

  let targetMember;
  try {
    const doc = await db.collection(MEMBERS_COL).doc(memberId).get();
    targetMember = doc.data;
  } catch (e) {
    return { ok: false, message: '成员不存在' };
  }

  if (!targetMember || targetMember.groupId !== groupId || targetMember.status !== 'active') {
    return { ok: false, message: '成员不存在' };
  }
  if (targetMember.role === 'leader') return { ok: false, message: '不能移除首领，请先转让首领' };
  if (myRole === 'deputy' && targetMember.role === 'deputy') return { ok: false, message: '副手不能移除其他副手' };

  await db.collection(MEMBERS_COL).doc(memberId).update({
    data: { status: 'removed', updatedAt: db.serverDate() }
  });

  return { ok: true };
}

// ========== addGroupClan ==========

async function addGroupClan(event, openid) {
  const { groupId, clanTag: rawClanTag, type } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!rawClanTag || !rawClanTag.trim()) return { ok: false, message: '请输入部落标签' };

  const clanType = type || 'branch';
  if (!['main', 'branch'].includes(clanType)) return { ok: false, message: '类型只能是 main 或 branch' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  let formattedTag = rawClanTag.trim();
  if (!formattedTag.startsWith('#')) formattedTag = '#' + formattedTag;
  formattedTag = formattedTag.toUpperCase();

  const existing = await db.collection(CLANS_COL).where({
    groupId, clanTag: formattedTag, status: 'active'
  }).limit(1).get();

  if (existing.data && existing.data.length > 0) return { ok: false, message: '该部落已在部落组中' };

  let clanName = '', clanLevel = 0, badgeUrl = '', warLeagueName = '';

  try {
    const encoded = encodeTag(formattedTag);
    const clanRes = await clashRequest(`/clans/${encoded}`);
    if (!clanRes.ok) return { ok: false, message: clanRes.message || '获取部落信息失败，请检查标签' };
    const clan = clanRes.data;
    clanName = clan.name || '';
    clanLevel = clan.clanLevel || 0;
    badgeUrl = clan.badgeUrls ? (clan.badgeUrls.small || clan.badgeUrls.medium || '') : '';
    warLeagueName = clan.warLeague ? clan.warLeague.name || '' : '';
  } catch (e) {
    return { ok: false, message: '获取部落信息失败' };
  }

  const now = db.serverDate();

  if (clanType === 'main') {
    try {
      const mainClans = await db.collection(CLANS_COL).where({
        groupId, type: 'main', status: 'active'
      }).get();
      for (const mc of (mainClans.data || [])) {
        await db.collection(CLANS_COL).doc(mc._id).update({ data: { type: 'branch', updatedAt: now } });
      }
    } catch (e) {
      console.warn('转换旧总部失败:', e.message);
    }
  }

  const record = {
    groupId, clanTag: formattedTag, clanName, clanLevel, badgeUrl, warLeagueName,
    type: clanType, status: 'active',
    addedBy: openid, createdAt: now, updatedAt: now
  };

  const result = await db.collection(CLANS_COL).add({ data: record });
  console.log('[addGroupClan] added:', result._id, 'clan:', clanName, 'type:', clanType);

  // 如果添加的是总部，同步 groupTag
  if (clanType === 'main') {
    try {
      await db.collection(GROUPS_COL).doc(groupId).update({
        data: { groupTag: formattedTag, updatedAt: now }
      });
    } catch (e) {
      console.warn('同步 groupTag 失败:', e.message);
    }
  }

  return { ok: true, clanId: result._id, clan: { ...record, _id: result._id } };
}

// ========== updateGroupClanType ==========

async function updateGroupClanType(event, openid) {
  const { groupId, groupClanId, type } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!groupClanId) return { ok: false, message: '缺少部落 ID' };
  if (!['main', 'branch'].includes(type)) return { ok: false, message: '类型只能是 main 或 branch' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  let targetClan;
  try {
    const doc = await db.collection(CLANS_COL).doc(groupClanId).get();
    targetClan = doc.data;
  } catch (e) {
    return { ok: false, message: '部落不存在' };
  }

  if (!targetClan || targetClan.groupId !== groupId || targetClan.status !== 'active') {
    return { ok: false, message: '部落不存在' };
  }

  const now = db.serverDate();

  if (type === 'main') {
    try {
      const mainClans = await db.collection(CLANS_COL).where({
        groupId, type: 'main', status: 'active', _id: _.neq(groupClanId)
      }).get();
      for (const mc of (mainClans.data || [])) {
        await db.collection(CLANS_COL).doc(mc._id).update({ data: { type: 'branch', updatedAt: now } });
      }
    } catch (e) {
      console.warn('转换旧总部失败:', e.message);
    }
  }

  await db.collection(CLANS_COL).doc(groupClanId).update({ data: { type, updatedAt: now } });

  // 如果改为 main，同步 groupTag
  if (type === 'main') {
    try {
      await db.collection(GROUPS_COL).doc(groupId).update({
        data: { groupTag: targetClan.clanTag, updatedAt: now }
      });
    } catch (e) {
      console.warn('同步 groupTag 失败:', e.message);
    }
  }

  return { ok: true };
}

// ========== removeGroupClan ==========

async function removeGroupClan(event, openid) {
  const { groupId, groupClanId } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!groupClanId) return { ok: false, message: '缺少部落 ID' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  let targetClan;
  try {
    const doc = await db.collection(CLANS_COL).doc(groupClanId).get();
    targetClan = doc.data;
  } catch (e) {
    return { ok: false, message: '部落不存在' };
  }

  if (!targetClan || targetClan.groupId !== groupId || targetClan.status !== 'active') {
    return { ok: false, message: '部落不存在' };
  }

  await db.collection(CLANS_COL).doc(groupClanId).update({
    data: { status: 'removed', updatedAt: db.serverDate() }
  });

  // 如果移除的是总部，清空 groupTag
  if (targetClan.type === 'main') {
    try {
      await db.collection(GROUPS_COL).doc(groupId).update({
        data: { groupTag: '', updatedAt: db.serverDate() }
      });
    } catch (e) {
      console.warn('清空 groupTag 失败:', e.message);
    }
  }

  return { ok: true };
}

// ========== createGroupInvite ==========

async function createGroupInvite(event, openid) {
  const { groupId, role } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  const targetRole = role || 'member';
  if (!['deputy', 'member'].includes(targetRole)) return { ok: false, message: '邀请角色只能是 deputy 或 member' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;
  if (myRole === 'deputy' && targetRole === 'deputy') {
    return { ok: false, message: '副手只能邀请成员，不能邀请副手' };
  }

  // 获取部落组名称
  let groupName = '';
  try {
    const groupDoc = await db.collection(GROUPS_COL).doc(groupId).get();
    groupName = groupDoc.data ? groupDoc.data.name || '' : '';
  } catch (e) {}

  const inviteCode = generateInviteCode();
  const inviteToken = generateInviteToken();
  const now = db.serverDate();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 天

  const record = {
    groupId, groupName,
    inviteCode, inviteToken,
    role: targetRole,
    status: 'active',
    createdBy: openid,
    createdByRole: myRole,
    createdAt: now,
    expiresAt: expiresAt.toISOString(),
    usedCount: 0,
    maxUses: 0 // 0 = 不限
  };

  await db.collection(INVITES_COL).add({ data: record });

  const path = `/pages/group/join/join?groupId=${groupId}&token=${inviteToken}`;

  return { ok: true, inviteCode, inviteToken, path, groupName };
}

// ========== getInviteInfo ==========

async function getInviteInfo(event, openid) {
  const { groupId, token } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!token) return { ok: false, message: '缺少邀请令牌' };

  // 查找邀请
  let invite;
  try {
    const res = await db.collection(INVITES_COL).where({
      groupId, inviteToken: token, status: 'active'
    }).limit(1).get();
    if (!res.data || res.data.length === 0) return { ok: false, message: '邀请无效或已过期' };
    invite = res.data[0];
  } catch (e) {
    return { ok: false, message: '查询邀请失败' };
  }

  // 检查过期
  if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
    return { ok: false, message: '邀请已过期' };
  }

  // 获取部落组信息
  let groupName = invite.groupName || '';
  if (!groupName) {
    try {
      const groupDoc = await db.collection(GROUPS_COL).doc(groupId).get();
      groupName = groupDoc.data ? groupDoc.data.name || '' : '';
    } catch (e) {}
  }

  // 检查当前用户是否已加入
  let alreadyJoined = false;
  if (openid) {
    const member = await getGroupMember(groupId, openid);
    if (member) alreadyJoined = true;
  }

  const roleTextMap = { deputy: '副手', member: '成员' };

  return {
    ok: true,
    groupId,
    groupName,
    inviteRole: invite.role,
    inviteRoleText: roleTextMap[invite.role] || '成员',
    alreadyJoined
  };
}

// ========== acceptGroupInvite ==========

async function acceptGroupInvite(event, openid) {
  const { groupId, token, profileNickName, profileAvatarUrl, playerTag: rawPlayerTag } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!token) return { ok: false, message: '缺少邀请令牌' };

  // 查找邀请
  let invite;
  try {
    const res = await db.collection(INVITES_COL).where({
      groupId, inviteToken: token, status: 'active'
    }).limit(1).get();
    if (!res.data || res.data.length === 0) return { ok: false, message: '邀请无效或已过期' };
    invite = res.data[0];
  } catch (e) {
    return { ok: false, message: '查询邀请失败' };
  }

  // 检查过期
  if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
    return { ok: false, message: '邀请已过期' };
  }

  // 检查是否已是成员
  const existing = await getGroupMember(groupId, openid);
  if (existing) return { ok: true, message: '你已是成员', alreadyJoined: true };

  // 处理 playerTag
  let playerTag = (rawPlayerTag || '').trim();
  if (playerTag && !playerTag.startsWith('#')) playerTag = '#' + playerTag;
  if (playerTag) playerTag = playerTag.toUpperCase();

  let playerName = '';
  if (playerTag) {
    try {
      const encoded = encodeTag(playerTag);
      const playerRes = await clashRequest(`/players/${encoded}`);
      if (playerRes.ok && playerRes.data) playerName = playerRes.data.name || '';
    } catch (e) {}
  }

  const now = db.serverDate();

  const record = {
    groupId,
    _openid: openid,
    displayName: profileNickName || '',
    avatarUrl: profileAvatarUrl || '',
    playerTag: playerTag || '',
    playerName,
    role: invite.role || 'member',
    status: 'active',
    invitedBy: invite.createdBy,
    joinedAt: now,
    updatedAt: now
  };

  const result = await db.collection(MEMBERS_COL).add({ data: record });

  // 更新邀请使用次数
  try {
    await db.collection(INVITES_COL).doc(invite._id).update({
      data: { usedCount: _.inc(1) }
    });
  } catch (e) {}

  return { ok: true, memberId: result._id, message: '加入成功' };
}

// ========== updateMyGroupProfile ==========

async function updateMyGroupProfile(event, openid) {
  const { groupId, displayName, avatarUrl, playerTag: rawPlayerTag } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  const memberCheck = await requireGroupMember(groupId, openid);
  if (!memberCheck.ok) return memberCheck;

  const updateData = { updatedAt: db.serverDate() };
  if (displayName !== undefined) updateData.displayName = displayName;
  if (avatarUrl !== undefined) updateData.avatarUrl = avatarUrl;

  if (rawPlayerTag !== undefined) {
    let playerTag = rawPlayerTag.trim();
    if (playerTag && !playerTag.startsWith('#')) playerTag = '#' + playerTag;
    if (playerTag) playerTag = playerTag.toUpperCase();
    updateData.playerTag = playerTag;

    // 如果传了 playerTag，尝试获取 playerName
    if (playerTag) {
      try {
        const encoded = encodeTag(playerTag);
        const playerRes = await clashRequest(`/players/${encoded}`);
        if (playerRes.ok && playerRes.data) updateData.playerName = playerRes.data.name || '';
      } catch (e) {}
    } else {
      updateData.playerName = '';
    }
  }

  await db.collection(MEMBERS_COL).doc(memberCheck.member._id).update({ data: updateData });
  return { ok: true };
}

// ========== searchGroupByTag ==========

async function searchGroupByTag(event, openid) {
  let { groupTag } = event;
  if (!groupTag || !groupTag.trim()) return { ok: false, message: '请输入搜索内容' };

  let rawInput = groupTag.trim();
  groupTag = rawInput.toUpperCase();
  if (!groupTag.startsWith('#')) groupTag = '#' + groupTag;

  let group = null;

  // 先查 clan_groups.groupTag
  try {
    const res = await db.collection(GROUPS_COL).where({
      groupTag, status: 'active'
    }).limit(1).get();
    if (res.data && res.data.length > 0) group = res.data[0];
  } catch (e) {}

  // 如果查不到，查 clan_group_clans 中 type='main' 且 clanTag 匹配
  if (!group) {
    try {
      const clanRes = await db.collection(CLANS_COL).where({
        clanTag: groupTag, type: 'main', status: 'active'
      }).limit(1).get();
      if (clanRes.data && clanRes.data.length > 0) {
        const groupId = clanRes.data[0].groupId;
        const groupDoc = await db.collection(GROUPS_COL).doc(groupId).get();
        if (groupDoc.data && groupDoc.data.status === 'active') group = groupDoc.data;
      }
    } catch (e) {}
  }

  // 还是查不到，尝试按照名称模糊搜索
  if (!group) {
    try {
      // 移除可能手动输入的 # 用于名称搜索
      let nameQuery = rawInput.replace(/^#/, '');
      if (nameQuery) {
        const nameRes = await db.collection(GROUPS_COL).where({
          name: db.RegExp({ regexp: nameQuery, options: 'i' }),
          status: 'active'
        }).limit(1).get();
        if (nameRes.data && nameRes.data.length > 0) group = nameRes.data[0];
      }
    } catch (e) {}
  }

  if (!group) return { ok: false, message: '未找到该部落组' };

  // 检查当前用户是否已加入
  let joined = false;
  let pending = false;
  if (openid) {
    const member = await getGroupMember(group._id, openid);
    if (member) joined = true;

    if (!joined) {
      try {
        const reqRes = await db.collection(REQUESTS_COL).where({
          groupId: group._id, _openid: openid, status: 'pending'
        }).limit(1).get();
        if (reqRes.data && reqRes.data.length > 0) pending = true;
      } catch (e) {}
    }
  }

  // 获取总部部落信息
  let mainClan = null;
  try {
    const mainClanRes = await db.collection(CLANS_COL).where({
      groupId: group._id, type: 'main', status: 'active'
    }).limit(1).get();
    mainClan = mainClanRes.data && mainClanRes.data.length > 0 ? mainClanRes.data[0] : null;
  } catch (e) {}

  // 统计成员数和部落数
  let memberCount = 0, clanCount = 0;
  try {
    const mc = await db.collection(MEMBERS_COL).where({ groupId: group._id, status: 'active' }).count();
    memberCount = mc.total || 0;
  } catch (e) {}
  try {
    const cc = await db.collection(CLANS_COL).where({ groupId: group._id, status: 'active' }).count();
    clanCount = cc.total || 0;
  } catch (e) {}

  return {
    ok: true,
    group: {
      groupId: group._id,
      name: group.name,
      description: group.description,
      groupTag: group.groupTag || '',
      joinApprovalRequired: group.joinApprovalRequired !== false,
      mainClan: mainClan ? { clanTag: mainClan.clanTag, clanName: mainClan.clanName, badgeUrl: mainClan.badgeUrl } : null,
      memberCount,
      clanCount
    },
    joined,
    pending
  };
}

// ========== joinGroupByTag ==========

async function joinGroupByTag(event, openid) {
  const { groupId, displayName, avatarUrl, playerTag: rawPlayerTag, message } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  // 检查 group 是否存在且 active
  let group;
  try {
    const doc = await db.collection(GROUPS_COL).doc(groupId).get();
    group = doc.data;
  } catch (e) {
    return { ok: false, message: '部落组不存在' };
  }
  if (!group || group.status !== 'active') return { ok: false, message: '部落组不存在或已禁用' };

  // 检查是否已是成员
  const existing = await getGroupMember(groupId, openid);
  if (existing) return { ok: true, joined: true, message: '你已是成员' };

  // 处理 playerTag
  let playerTag = (rawPlayerTag || '').trim();
  if (playerTag && !playerTag.startsWith('#')) playerTag = '#' + playerTag;
  if (playerTag) playerTag = playerTag.toUpperCase();

  let playerName = '';
  if (playerTag) {
    try {
      const encoded = encodeTag(playerTag);
      const playerRes = await clashRequest(`/players/${encoded}`);
      if (playerRes.ok && playerRes.data) playerName = playerRes.data.name || '';
    } catch (e) {}
  }

  const now = db.serverDate();

  // 不需要审核：直接加入
  if (group.joinApprovalRequired === false) {
    const record = {
      groupId, _openid: openid,
      displayName: displayName || '',
      avatarUrl: avatarUrl || '',
      playerTag: playerTag || '',
      playerName,
      role: 'member', status: 'active',
      invitedBy: '', joinedAt: now, updatedAt: now
    };
    await db.collection(MEMBERS_COL).add({ data: record });
    return { ok: true, joined: true, message: '加入成功' };
  }

  // 需要审核：创建申请
  // 检查是否已有 pending 申请
  try {
    const existingReq = await db.collection(REQUESTS_COL).where({
      groupId, _openid: openid, status: 'pending'
    }).limit(1).get();
    if (existingReq.data && existingReq.data.length > 0) {
      return { ok: true, pending: true, message: '你已提交申请，请等待审核' };
    }
  } catch (e) {}

  const record = {
    groupId,
    groupTag: group.groupTag || '',
    _openid: openid,
    displayName: displayName || '',
    avatarUrl: avatarUrl || '',
    playerTag: playerTag || '',
    playerName,
    status: 'pending',
    message: message || '',
    createdAt: now,
    updatedAt: now
  };

  await db.collection(REQUESTS_COL).add({ data: record });
  return { ok: true, pending: true, message: '申请已提交，等待首领或副手同意' };
}

// ========== listJoinRequests ==========

async function listJoinRequests(event, openid) {
  const { groupId, status } = event;
  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const query = { groupId };
  if (status) query.status = status;

  try {
    const res = await db.collection(REQUESTS_COL).where(query).get();
    return { ok: true, requests: res.data || [] };
  } catch (e) {
    return { ok: false, message: '查询申请失败' };
  }
}

// ========== handleJoinRequest ==========

async function handleJoinRequest(event, openid) {
  const { groupId, requestId, actionType } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!requestId) return { ok: false, message: '缺少申请 ID' };
  if (!['approve', 'reject'].includes(actionType)) return { ok: false, message: '无效操作' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  // 查申请记录
  let request;
  try {
    const doc = await db.collection(REQUESTS_COL).doc(requestId).get();
    request = doc.data;
  } catch (e) {
    return { ok: false, message: '申请不存在' };
  }

  if (!request || request.groupId !== groupId || request.status !== 'pending') {
    return { ok: false, message: '申请不存在或已处理' };
  }

  const now = db.serverDate();

  if (actionType === 'reject') {
    await db.collection(REQUESTS_COL).doc(requestId).update({
      data: { status: 'rejected', handledBy: openid, handledAt: now, updatedAt: now }
    });
    return { ok: true, message: '已拒绝' };
  }

  // approve
  // 再次检查申请人是否已是 active 成员
  const existing = await getGroupMember(groupId, request._openid);
  if (!existing) {
    // 尝试从用户资料获取微信昵称和头像
    let wxNickName = '';
    let wxAvatarUrl = '';
    try {
      const userRes = await db.collection(USER_COL).where({ _openid: request._openid }).limit(1).get();
      if (userRes.data && userRes.data.length > 0) {
        wxNickName = userRes.data[0].nickName || '';
        wxAvatarUrl = userRes.data[0].avatarUrl || '';
      }
    } catch (e) {}

    const record = {
      groupId, _openid: request._openid,
      displayName: request.displayName || wxNickName || '',
      avatarUrl: request.avatarUrl || wxAvatarUrl || '',
      playerTag: request.playerTag || '',
      playerName: request.playerName || '',
      role: 'member', status: 'active',
      invitedBy: openid, joinedAt: now, updatedAt: now
    };
    await db.collection(MEMBERS_COL).add({ data: record });
  }

  await db.collection(REQUESTS_COL).doc(requestId).update({
    data: { status: 'approved', handledBy: openid, handledAt: now, updatedAt: now }
  });

  return { ok: true, message: '已同意' };
}

// ========== updateGroupJoinSettings ==========

async function updateGroupJoinSettings(event, openid) {
  const { groupId, joinApprovalRequired } = event;
  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  await db.collection(GROUPS_COL).doc(groupId).update({
    data: { joinApprovalRequired: !!joinApprovalRequired, updatedAt: db.serverDate() }
  });

  return { ok: true };
}

// ========== leaveGroup ==========

async function leaveGroup(event, openid) {
  const { groupId } = event;
  if (!groupId) return { ok: false, message: '缺少部落组 ID' };

  const member = await getGroupMember(groupId, openid);
  if (!member) return { ok: false, message: '你不是该部落组成员' };

  // 统计 active 成员数量
  const countRes = await db.collection(MEMBERS_COL).where({
    groupId, status: 'active'
  }).count();
  const memberCount = countRes.total || 0;

  // 首领退出限制
  if (member.role === 'leader' && memberCount > 1) {
    return { ok: false, message: '请先转让首领或移除其他成员后再退出' };
  }

  const now = db.serverDate();

  // 标记成员为 removed
  await db.collection(MEMBERS_COL).doc(member._id).update({
    data: { status: 'removed', leftAt: now, updatedAt: now }
  });

  // 如果首领是唯一成员，退出后禁用部落组
  if (member.role === 'leader' && memberCount <= 1) {
    await db.collection(GROUPS_COL).doc(groupId).update({
      data: { status: 'disabled', disabledAt: now, updatedAt: now }
    });
  }

  return { ok: true, groupDisabled: member.role === 'leader' && memberCount <= 1 };
}
