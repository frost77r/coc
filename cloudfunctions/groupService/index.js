// groupService 云函数
// 部落组管理：创建、成员、部落、权限

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const GROUPS_COL = 'clan_groups';
const MEMBERS_COL = 'clan_group_members';
const CLANS_COL = 'clan_group_clans';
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

// ========== 公共权限函数 ==========

async function getGroupMember(groupId, openid) {
  try {
    const res = await db.collection(MEMBERS_COL).where({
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

function isGroupAdmin(role) {
  return role === 'leader' || role === 'deputy';
}

function isGroupLeader(role) {
  return role === 'leader';
}

async function requireGroupMember(groupId, openid) {
  const member = await getGroupMember(groupId, openid);
  if (!member) {
    return { ok: false, message: '你不是该部落组成员' };
  }
  return { ok: true, member };
}

async function requireGroupAdmin(groupId, openid) {
  const member = await getGroupMember(groupId, openid);
  if (!member) {
    return { ok: false, message: '你不是该部落组成员' };
  }
  if (!isGroupAdmin(member.role)) {
    return { ok: false, message: '仅首领或副手可操作' };
  }
  return { ok: true, member };
}

// ========== createGroup ==========

async function createGroup(event, openid) {
  const { name, description, mainClanTag } = event;

  if (!name || !name.trim()) {
    return { ok: false, message: '请输入部落组名称' };
  }

  // 检查用户是否已有同名部落组（可选，不强制唯一）
  const now = db.serverDate();

  // 创建部落组
  const groupRecord = {
    name: name.trim(),
    description: (description || '').trim(),
    ownerOpenid: openid,
    status: 'active',
    createdAt: now,
    updatedAt: now
  };

  const groupResult = await db.collection(GROUPS_COL).add({ data: groupRecord });
  const groupId = groupResult._id;

  // 获取用户信息用于成员记录
  let playerName = '';
  let playerTag = '';
  try {
    const bindings = await db.collection(PLAYER_COL).where({
      _openid: openid,
      isDefault: true
    }).limit(1).get();
    if (bindings.data && bindings.data.length > 0) {
      playerName = bindings.data[0].playerName || bindings.data[0].name || '';
      playerTag = bindings.data[0].playerTag || '';
    }
  } catch (e) {
    // 允许没有绑定账号
  }

  // 创建者自动成为 leader
  await db.collection(MEMBERS_COL).add({
    data: {
      groupId,
      _openid: openid,
      playerTag,
      playerName,
      role: 'leader',
      status: 'active',
      invitedBy: openid,
      joinedAt: now,
      updatedAt: now
    }
  });

  // 如果传了 mainClanTag，添加为总部
  if (mainClanTag) {
    let formattedTag = mainClanTag.trim();
    if (!formattedTag.startsWith('#')) formattedTag = '#' + formattedTag;

    try {
      const encoded = encodeTag(formattedTag);
      const clanRes = await clashRequest(`/clans/${encoded}`);
      if (clanRes.ok && clanRes.data) {
        const clan = clanRes.data;
        await db.collection(CLANS_COL).add({
          data: {
            groupId,
            clanTag: clan.tag || formattedTag,
            clanName: clan.name || '',
            clanLevel: clan.clanLevel || 0,
            badgeUrl: clan.badgeUrls ? (clan.badgeUrls.small || clan.badgeUrls.medium || '') : '',
            warLeagueName: clan.warLeague ? clan.warLeague.name || '' : '',
            type: 'main',
            status: 'active',
            addedBy: openid,
            createdAt: now,
            updatedAt: now
          }
        });
      }
    } catch (e) {
      console.warn('创建时添加总部部落失败:', e.message);
    }
  }

  return {
    ok: true,
    groupId,
    group: { ...groupRecord, _id: groupId }
  };
}

// ========== listMyGroups ==========

async function listMyGroups(openid) {
  // 查询当前用户所在的所有 active 成员记录
  const memberRes = await db.collection(MEMBERS_COL).where({
    _openid: openid,
    status: 'active'
  }).get();

  const memberships = memberRes.data || [];
  if (memberships.length === 0) {
    return { ok: true, groups: [] };
  }

  const groupIds = memberships.map(m => m.groupId);
  const memberMap = {};
  memberships.forEach(m => { memberMap[m.groupId] = m; });

  // 查询部落组信息
  const groupRes = await db.collection(GROUPS_COL).where({
    _id: _.in(groupIds),
    status: 'active'
  }).get();

  const groups = groupRes.data || [];
  const results = [];

  for (const group of groups) {
    const memberInfo = memberMap[group._id];
    if (!memberInfo) continue;

    // 统计成员数
    let memberCount = 0;
    try {
      const countRes = await db.collection(MEMBERS_COL).where({
        groupId: group._id,
        status: 'active'
      }).count();
      memberCount = countRes.total || 0;
    } catch (e) {}

    // 统计部落数
    let clanCount = 0;
    try {
      const clanCountRes = await db.collection(CLANS_COL).where({
        groupId: group._id,
        status: 'active'
      }).count();
      clanCount = clanCountRes.total || 0;
    } catch (e) {}

    // 获取总部部落
    let mainClan = null;
    try {
      const mainClanRes = await db.collection(CLANS_COL).where({
        groupId: group._id,
        type: 'main',
        status: 'active'
      }).limit(1).get();
      mainClan = mainClanRes.data && mainClanRes.data.length > 0 ? mainClanRes.data[0] : null;
    } catch (e) {}

    results.push({
      groupId: group._id,
      name: group.name,
      description: group.description,
      myRole: memberInfo.role,
      mainClan: mainClan ? {
        clanTag: mainClan.clanTag,
        clanName: mainClan.clanName,
        badgeUrl: mainClan.badgeUrl
      } : null,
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

  // 获取部落组信息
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

  // 获取成员列表
  const membersRes = await db.collection(MEMBERS_COL).where({
    groupId,
    status: 'active'
  }).orderBy('role', 'asc').orderBy('joinedAt', 'asc').get();

  // 获取部落列表
  const clansRes = await db.collection(CLANS_COL).where({
    groupId,
    status: 'active'
  }).orderBy('type', 'asc').orderBy('createdAt', 'asc').get();

  return {
    ok: true,
    group: {
      _id: group._id,
      name: group.name,
      description: group.description,
      ownerOpenid: group.ownerOpenid,
      status: group.status,
      createdAt: group.createdAt
    },
    myRole: memberCheck.member.role,
    members: membersRes.data || [],
    clans: clansRes.data || []
  };
}

// ========== addGroupMember ==========

async function addGroupMember(event, openid) {
  const { groupId, playerTag: rawPlayerTag, role } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!rawPlayerTag || !rawPlayerTag.trim()) return { ok: false, message: '请输入玩家标签' };

  const targetRole = role || 'member';
  if (!['deputy', 'member'].includes(targetRole)) {
    return { ok: false, message: '角色只能是 deputy 或 member' };
  }

  // 权限校验
  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;
  // deputy 不能添加 deputy
  if (myRole === 'deputy' && targetRole === 'deputy') {
    return { ok: false, message: '副手只能添加成员，不能添加副手' };
  }

  // 格式化玩家标签
  let formattedTag = rawPlayerTag.trim();
  if (!formattedTag.startsWith('#')) formattedTag = '#' + formattedTag;
  formattedTag = formattedTag.toUpperCase();

  // 通过 playerTag 查找 coc_player_bindings 中的 _openid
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

  if (!targetOpenid) {
    return { ok: false, message: '该玩家尚未使用小程序绑定账号，请先让玩家绑定' };
  }

  // 检查是否已经是成员
  const existing = await db.collection(MEMBERS_COL).where({
    groupId,
    _openid: targetOpenid,
    status: 'active'
  }).limit(1).get();

  if (existing.data && existing.data.length > 0) {
    return { ok: false, message: '该玩家已是部落组成员' };
  }

  // 如果 playerName 为空，尝试从 Clash API 获取
  if (!playerName) {
    try {
      const encoded = encodeTag(formattedTag);
      const playerRes = await clashRequest(`/players/${encoded}`);
      if (playerRes.ok && playerRes.data) {
        playerName = playerRes.data.name || '';
      }
    } catch (e) {}
  }

  const now = db.serverDate();
  const record = {
    groupId,
    _openid: targetOpenid,
    playerTag: formattedTag,
    playerName,
    role: targetRole,
    status: 'active',
    invitedBy: openid,
    joinedAt: now,
    updatedAt: now
  };

  const result = await db.collection(MEMBERS_COL).add({ data: record });
  return { ok: true, memberId: result._id, member: { ...record, _id: result._id } };
}

// ========== updateMemberRole ==========

async function updateMemberRole(event, openid) {
  const { groupId, memberId, role } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!memberId) return { ok: false, message: '缺少成员 ID' };
  if (!role) return { ok: false, message: '缺少目标角色' };

  // 不能通过此接口设为 leader
  if (role === 'leader') {
    return { ok: false, message: '不能通过此操作设置首领，请使用转让首领功能' };
  }
  if (!['deputy', 'member'].includes(role)) {
    return { ok: false, message: '无效的角色' };
  }

  // 权限校验
  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;

  // 获取目标成员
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

  // 不能修改 leader
  if (targetMember.role === 'leader') {
    return { ok: false, message: '不能修改首领的权限' };
  }

  // deputy 不能修改其他 deputy
  if (myRole === 'deputy' && targetMember.role === 'deputy') {
    return { ok: false, message: '副手不能修改其他副手的权限' };
  }

  // deputy 只能将 member 改为 member（即不允许 deputy 改角色）
  // 但为了灵活性，允许 deputy 把 member 改为 member（无实际变化）
  // 首领可以自由修改 deputy <-> member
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

  // 只有 leader 可以转让
  const memberCheck = await requireGroupMember(groupId, openid);
  if (!memberCheck.ok) return memberCheck;
  if (!isGroupLeader(memberCheck.member.role)) {
    return { ok: false, message: '只有首领可以转让首领' };
  }

  // 获取目标成员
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

  // 目标必须是 deputy
  if (targetMember.role !== 'deputy') {
    return { ok: false, message: '只能将首领转让给副手' };
  }

  const now = db.serverDate();

  // 执行转让：target 变 leader，当前 leader 变 deputy
  await db.collection(MEMBERS_COL).doc(targetMemberId).update({
    data: { role: 'leader', updatedAt: now }
  });

  await db.collection(MEMBERS_COL).doc(memberCheck.member._id).update({
    data: { role: 'deputy', updatedAt: now }
  });

  // 更新部落组 ownerOpenid
  await db.collection(GROUPS_COL).doc(groupId).update({
    data: { ownerOpenid: targetMember._openid, updatedAt: now }
  });

  return { ok: true, message: '首领已转让' };
}

// ========== removeGroupMember ==========

async function removeGroupMember(event, openid) {
  const { groupId, memberId } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!memberId) return { ok: false, message: '缺少成员 ID' };

  // 权限校验
  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  const myRole = adminCheck.member.role;

  // 获取目标成员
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

  // 不能移除 leader
  if (targetMember.role === 'leader') {
    return { ok: false, message: '不能移除首领，请先转让首领' };
  }

  // deputy 不能移除其他 deputy
  if (myRole === 'deputy' && targetMember.role === 'deputy') {
    return { ok: false, message: '副手不能移除其他副手' };
  }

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
  if (!['main', 'branch'].includes(clanType)) {
    return { ok: false, message: '类型只能是 main 或 branch' };
  }

  // 权限校验
  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  let formattedTag = rawClanTag.trim();
  if (!formattedTag.startsWith('#')) formattedTag = '#' + formattedTag;
  formattedTag = formattedTag.toUpperCase();

  // 检查是否已存在
  const existing = await db.collection(CLANS_COL).where({
    groupId,
    clanTag: formattedTag,
    status: 'active'
  }).limit(1).get();

  if (existing.data && existing.data.length > 0) {
    return { ok: false, message: '该部落已在部落组中' };
  }

  // 调 Clash API 获取部落信息
  let clanName = '';
  let clanLevel = 0;
  let badgeUrl = '';
  let warLeagueName = '';

  try {
    const encoded = encodeTag(formattedTag);
    const clanRes = await clashRequest(`/clans/${encoded}`);
    if (!clanRes.ok) {
      return { ok: false, message: clanRes.message || '获取部落信息失败，请检查标签' };
    }
    const clan = clanRes.data;
    clanName = clan.name || '';
    clanLevel = clan.clanLevel || 0;
    badgeUrl = clan.badgeUrls ? (clan.badgeUrls.small || clan.badgeUrls.medium || '') : '';
    warLeagueName = clan.warLeague ? clan.warLeague.name || '' : '';
  } catch (e) {
    return { ok: false, message: '获取部落信息失败' };
  }

  const now = db.serverDate();

  // 如果设为 main，先把其他 main 改为 branch
  if (clanType === 'main') {
    try {
      const mainClans = await db.collection(CLANS_COL).where({
        groupId,
        type: 'main',
        status: 'active'
      }).get();

      for (const mc of (mainClans.data || [])) {
        await db.collection(CLANS_COL).doc(mc._id).update({
          data: { type: 'branch', updatedAt: now }
        });
      }
    } catch (e) {
      console.warn('转换旧总部失败:', e.message);
    }
  }

  const record = {
    groupId,
    clanTag: formattedTag,
    clanName,
    clanLevel,
    badgeUrl,
    warLeagueName,
    type: clanType,
    status: 'active',
    addedBy: openid,
    createdAt: now,
    updatedAt: now
  };

  const result = await db.collection(CLANS_COL).add({ data: record });
  return { ok: true, clanId: result._id, clan: { ...record, _id: result._id } };
}

// ========== updateGroupClanType ==========

async function updateGroupClanType(event, openid) {
  const { groupId, groupClanId, type } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!groupClanId) return { ok: false, message: '缺少部落 ID' };
  if (!['main', 'branch'].includes(type)) {
    return { ok: false, message: '类型只能是 main 或 branch' };
  }

  // 权限校验
  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  // 获取目标部落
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

  // 如果改为 main，先把其他 main 改为 branch
  if (type === 'main') {
    try {
      const mainClans = await db.collection(CLANS_COL).where({
        groupId,
        type: 'main',
        status: 'active',
        _id: _.neq(groupClanId)
      }).get();

      for (const mc of (mainClans.data || [])) {
        await db.collection(CLANS_COL).doc(mc._id).update({
          data: { type: 'branch', updatedAt: now }
        });
      }
    } catch (e) {
      console.warn('转换旧总部失败:', e.message);
    }
  }

  await db.collection(CLANS_COL).doc(groupClanId).update({
    data: { type, updatedAt: now }
  });

  return { ok: true };
}

// ========== removeGroupClan ==========

async function removeGroupClan(event, openid) {
  const { groupId, groupClanId } = event;

  if (!groupId) return { ok: false, message: '缺少部落组 ID' };
  if (!groupClanId) return { ok: false, message: '缺少部落 ID' };

  // 权限校验
  const adminCheck = await requireGroupAdmin(groupId, openid);
  if (!adminCheck.ok) return adminCheck;

  // 获取目标部落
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

  return { ok: true };
}
