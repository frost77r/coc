// clanService 云函数
// 部落绑定与管理
// 管理部落需要用户有已验证的首领/副首领绑定
// 关注部落无需特殊权限

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const CLAN_COL = 'coc_clan_bindings';
const PLAYER_COL = 'coc_player_bindings';

function isClanManagerRole(role) {
  return ['leader', 'coLeader'].includes(role);
}

/**
 * 构建部落记录（从 Clash API 数据提取字段）
 */
function buildClanRecord(clan, openid, type) {
  return {
    _openid: openid,
    clanTag: clan.tag,
    clanName: clan.name,
    type,
    description: clan.description || '',
    clanType: clan.type || '',
    clanLevel: clan.clanLevel || 0,
    members: clan.members || 0,
    warLeague: clan.warLeague ? clan.warLeague.name : '',
    requiredTrophies: clan.requiredTrophies || 0,
    clanPoints: clan.clanPoints || 0,
    clanBuilderBasePoints: clan.clanBuilderBasePoints || 0,
    warFrequency: clan.warFrequency || '',
    warWinStreak: clan.warWinStreak || 0,
    warWins: clan.warWins || 0,
    warTies: clan.warTies || 0,
    warLosses: clan.warLosses || 0,
    isWarLogPublic: !!clan.isWarLogPublic,
    capitalHallLevel: (clan.clanCapital && clan.clanCapital.capitalHallLevel) || 0,
    labels: (clan.labels || []).map(l => ({ id: l.id, name: l.name })),
    badgeUrl: (clan.badgeUrls && clan.badgeUrls.small) || '',
    badgeUrls: clan.badgeUrls || {},
    rawClanSnapshot: clan
  };
}

/**
 * 清理部落记录，移除 rawClanSnapshot 后返回给前端
 */
function sanitizeClanRecord(record) {
  if (!record) return record;
  const { rawClanSnapshot, ...rest } = record;
  return rest;
}

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'bindClan': return await bindClan(event, openid);
      case 'followClan': return await followClan(event, openid);
      case 'listClans': return await listClans(openid);
      case 'setDefaultClan': return await setDefaultClan(event, openid);
      case 'removeClan': return await removeClan(event, openid);
      case 'syncClan': return await syncClan(event, openid);
      case 'health': {
        return {
          ok: true,
          service: 'clanService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length
        };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('clanService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== bindClan ==========
// 管理部落：需要用户有已验证的 leader/coLeader 绑定

async function bindClan(event, openid) {
  let { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请输入部落标签' };

  if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;
  const encoded = encodeTag(clanTag);

  // 1. 获取部落信息
  const clanRes = await clashRequest(`/clans/${encoded}`);
  if (!clanRes.ok) return clanRes;
  const clan = clanRes.data;

  // 2. 检查用户是否有已验证的首领/副首领绑定
  const bindings = await db.collection(PLAYER_COL).where({
    _openid: openid,
    verified: true,
    clanTag: clanTag,
    role: _.in(['leader', 'coLeader'])
  }).limit(1).get();

  if (!bindings.data || bindings.data.length === 0) {
    return { ok: false, message: '你不是该部落的首领或副首领，无法绑定管理。请先在村庄中绑定并验证你的玩家账号。' };
  }

  if (!isClanManagerRole(bindings.data[0].role)) {
    return { ok: false, message: '你不是该部落的首领或副首领，无法绑定管理。' };
  }

  // 3. 写入部落绑定
  const now = db.serverDate();
  const record = buildClanRecord(clan, openid, 'manage');
  record.updatedAt = now;

  const existing = await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).get();

  let recordId;
  if (existing.data && existing.data.length > 0) {
    await db.collection(CLAN_COL).doc(existing.data[0]._id).update({ data: record });
    recordId = existing.data[0]._id;
  } else {
    record.createdAt = now;
    const addRes = await db.collection(CLAN_COL).add({ data: record });
    recordId = addRes._id;
  }

  return { ok: true, id: recordId, clan: sanitizeClanRecord(record) };
}

// ========== followClan ==========
// 关注部落：无需特殊权限

async function followClan(event, openid) {
  let { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请输入部落标签' };

  if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;
  const encoded = encodeTag(clanTag);

  const clanRes = await clashRequest(`/clans/${encoded}`);
  if (!clanRes.ok) return clanRes;
  const clan = clanRes.data;

  const now = db.serverDate();
  const record = buildClanRecord(clan, openid, 'follow');
  record.updatedAt = now;

  const existing = await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).get();

  let recordId;
  if (existing.data && existing.data.length > 0) {
    await db.collection(CLAN_COL).doc(existing.data[0]._id).update({ data: record });
    recordId = existing.data[0]._id;
  } else {
    record.createdAt = now;
    const addRes = await db.collection(CLAN_COL).add({ data: record });
    recordId = addRes._id;
  }

  return { ok: true, id: recordId, clan: sanitizeClanRecord(record) };
}

// ========== listClans ==========

async function listClans(openid) {
  const result = await db.collection(CLAN_COL)
    .where({ _openid: openid })
    .orderBy('type', 'asc')
    .orderBy('updatedAt', 'desc')
    .get();

  // 读取默认部落
  const settings = await db.collection('coc_user_settings').where({ _openid: openid }).get();
  const defaultClanTag = (settings.data && settings.data.length > 0) ? (settings.data[0].defaultClanTag || '') : '';

  const clans = (result.data || []).map(sanitizeClanRecord);
  return { ok: true, clans, defaultClanTag };
}

// ========== setDefaultClan ==========

async function setDefaultClan(event, openid) {
  let { clanTag } = event;
  if (!clanTag) return { ok: false, message: '缺少 clanTag' };

  if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;

  // 校验部落属于当前用户
  const binding = await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).limit(1).get();

  if (!binding.data || binding.data.length === 0) {
    return { ok: false, message: '部落不存在或无权限' };
  }

  const now = db.serverDate();
  const settings = await db.collection('coc_user_settings').where({ _openid: openid }).get();

  if (settings.data && settings.data.length > 0) {
    await db.collection('coc_user_settings').doc(settings.data[0]._id).update({
      data: { defaultClanTag: clanTag, updatedAt: now }
    });
  } else {
    await db.collection('coc_user_settings').add({
      data: { _openid: openid, defaultPlayerTag: '', defaultClanTag: clanTag, createdAt: now, updatedAt: now }
    });
  }

  return { ok: true, defaultClanTag: clanTag };
}

// ========== removeClan ==========

async function removeClan(event, openid) {
  let { clanTag } = event;
  if (!clanTag) return { ok: false, message: '缺少 clanTag' };
  if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;

  await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).remove();

  // 如果删除的是默认部落，更新默认部落
  const settings = await db.collection('coc_user_settings').where({ _openid: openid }).get();
  if (settings.data && settings.data.length > 0 && settings.data[0].defaultClanTag === clanTag) {
    const remaining = await db.collection(CLAN_COL)
      .where({ _openid: openid })
      .orderBy('type', 'asc')
      .orderBy('updatedAt', 'desc')
      .limit(1)
      .get();

    const newDefault = remaining.data && remaining.data.length > 0 ? remaining.data[0].clanTag : '';

    await db.collection('coc_user_settings').doc(settings.data[0]._id).update({
      data: {
        defaultClanTag: newDefault,
        updatedAt: db.serverDate()
      }
    });
  }

  return { ok: true };
}

// ========== syncClan ==========

async function syncClan(event, openid) {
  let { clanTag } = event;
  if (!clanTag) return { ok: false, message: '缺少 clanTag' };

  if (!clanTag.startsWith('#')) clanTag = '#' + clanTag;
  const encoded = encodeTag(clanTag);

  const clanRes = await clashRequest(`/clans/${encoded}`);
  if (!clanRes.ok) return clanRes;
  const clan = clanRes.data;

  const now = db.serverDate();
  const updateData = buildClanRecord(clan, openid, '');
  delete updateData._openid;
  delete updateData.type;
  delete updateData.createdAt;
  updateData.updatedAt = now;

  await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).update({ data: updateData });

  return {
    ok: true,
    clan: {
      clanName: clan.name,
      clanLevel: clan.clanLevel,
      members: clan.members,
      warLeague: clan.warLeague ? clan.warLeague.name : ''
    }
  };
}
