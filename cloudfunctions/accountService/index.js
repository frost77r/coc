// accountService 云函数
// 玩家账号绑定管理

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const PLAYER_COL = 'coc_player_bindings';
const SETTINGS_COL = 'coc_user_settings';

// ========== 返回数据清洗 ==========
// 数据库里保留 rawPlayerSnapshot，但不传给前端

function sanitizePlayerRecord(record) {
  return {
    _openid: record._openid,
    playerTag: record.playerTag,
    playerName: record.playerName,
    townHallLevel: record.townHallLevel,
    trophies: record.trophies,
    expLevel: record.expLevel,
    clanTag: record.clanTag,
    clanName: record.clanName,
    role: record.role,
    warPreference: record.warPreference,
    heroes: record.heroes,
    heroTotalLevel: record.heroTotalLevel,
    verified: record.verified,
    verifyStatus: record.verifyStatus,
    isDefault: record.isDefault,
    updatedAt: record.updatedAt,
    lastSyncAt: record.lastSyncAt
  };
}

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'bindPlayer': return await bindPlayer(event, openid);
      case 'listPlayers': return await listPlayers(openid);
      case 'setDefaultPlayer': return await setDefaultPlayer(event, openid);
      case 'removePlayer': return await removePlayer(event, openid);
      case 'syncPlayer': return await syncPlayer(event, openid);
      case 'getPlayerFull': return await getPlayerFull(event, openid);
      case 'health': {
        return {
          ok: true,
          service: 'accountService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length
        };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('accountService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== bindPlayer ==========

async function bindPlayer(event, openid) {
  let { playerTag, token } = event;
  if (!playerTag) return { ok: false, message: '请输入玩家标签' };

  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;
  const encoded = encodeTag(playerTag);

  // 1. 获取玩家资料
  const playerRes = await clashRequest(`/players/${encoded}`);
  if (!playerRes.ok) return playerRes;
  const player = playerRes.data;

  // 2. 如果有 token，验证身份
  let verified = false;
  let verifyStatus = '未验证';
  if (token && token.trim()) {
    const verifyRes = await clashRequest(`/players/${encoded}/verifytoken`, {
      method: 'POST',
      body: { token: token.trim() }
    });
    if (verifyRes.ok && verifyRes.data) {
      const s = verifyRes.data.status;
      if (s === 'ok' || s === 'OK' || s === 'valid') {
        verified = true;
        verifyStatus = '已验证';
      } else {
        verifyStatus = '验证失败';
      }
    } else {
      verifyStatus = '验证失败';
    }
  }

  // 3. 计算英雄总级
  const heroes = (player.heroes || []).filter(h => h.village === 'home' || !h.village).map(h => ({
    name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village
  }));
  const heroTotalLevel = heroes.reduce((sum, h) => sum + (h.level || 0), 0);

  const now = db.serverDate();

  // 4. 查找已有绑定
  const existing = await db.collection(PLAYER_COL).where({
    _openid: openid, playerTag: playerTag
  }).get();

  const record = {
    _openid: openid,
    playerTag,
    playerName: player.name || '',
    townHallLevel: player.townHallLevel || 0,
    trophies: player.trophies || 0,
    expLevel: player.expLevel || 0,
    clanTag: player.clan ? player.clan.tag : '',
    clanName: player.clan ? player.clan.name : '',
    role: player.role || '',
    warPreference: player.warPreference || '',
    heroes,
    heroTotalLevel,
    verified,
    verifyStatus,
    rawPlayerSnapshot: player,
    updatedAt: now,
    lastSyncAt: now
  };

  let recordId;
  if (existing.data && existing.data.length > 0) {
    await db.collection(PLAYER_COL).doc(existing.data[0]._id).update({ data: record });
    recordId = existing.data[0]._id;
  } else {
    record.createdAt = now;
    const count = await db.collection(PLAYER_COL).where({ _openid: openid }).count();
    record.isDefault = count.total === 0;
    const addRes = await db.collection(PLAYER_COL).add({ data: record });
    recordId = addRes._id;
  }

  // 5. 更新默认设置
  const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
  if (settings.data && settings.data.length > 0) {
    if (!settings.data[0].defaultPlayerTag) {
      await db.collection(SETTINGS_COL).doc(settings.data[0]._id).update({
        data: { defaultPlayerTag: playerTag, updatedAt: now }
      });
    }
  } else {
    await db.collection(SETTINGS_COL).add({
      data: { _openid: openid, defaultPlayerTag: playerTag, defaultClanTag: '', createdAt: now, updatedAt: now }
    });
  }

  return { ok: true, id: recordId, player: sanitizePlayerRecord(record) };
}

// ========== listPlayers ==========

async function listPlayers(openid) {
  const result = await db.collection(PLAYER_COL)
    .where({ _openid: openid })
    .orderBy('isDefault', 'desc')
    .orderBy('updatedAt', 'desc')
    .get();

  const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
  const defaultTag = (settings.data && settings.data.length > 0) ? settings.data[0].defaultPlayerTag : '';

  const players = (result.data || []).map(sanitizePlayerRecord);
  return { ok: true, players, defaultPlayerTag: defaultTag };
}

// ========== setDefaultPlayer ==========

async function setDefaultPlayer(event, openid) {
  const { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };

  // 校验玩家账号属于当前用户
  const binding = await db.collection(PLAYER_COL).where({
    _openid: openid, playerTag: playerTag
  }).limit(1).get();

  if (!binding.data || binding.data.length === 0) {
    return { ok: false, message: '账号不存在或无权限' };
  }

  const now = db.serverDate();

  await db.collection(PLAYER_COL).where({ _openid: openid }).update({
    data: { isDefault: false }
  });

  await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).update({
    data: { isDefault: true }
  });

  const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
  if (settings.data && settings.data.length > 0) {
    await db.collection(SETTINGS_COL).doc(settings.data[0]._id).update({
      data: { defaultPlayerTag: playerTag, updatedAt: now }
    });
  } else {
    await db.collection(SETTINGS_COL).add({
      data: { _openid: openid, defaultPlayerTag: playerTag, defaultClanTag: '', createdAt: now, updatedAt: now }
    });
  }

  return { ok: true };
}

// ========== removePlayer ==========

async function removePlayer(event, openid) {
  const { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };

  await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).remove();

  const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
  if (settings.data && settings.data.length > 0 && settings.data[0].defaultPlayerTag === playerTag) {
    const remaining = await db.collection(PLAYER_COL).where({ _openid: openid }).limit(1).get();
    const newDefault = (remaining.data && remaining.data.length > 0) ? remaining.data[0].playerTag : '';
    await db.collection(SETTINGS_COL).doc(settings.data[0]._id).update({
      data: { defaultPlayerTag: newDefault, updatedAt: db.serverDate() }
    });
  }

  return { ok: true };
}

// ========== syncPlayer ==========

async function syncPlayer(event, openid) {
  const { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };

  const encoded = encodeTag(playerTag);
  const playerRes = await clashRequest(`/players/${encoded}`);
  if (!playerRes.ok) return playerRes;
  const player = playerRes.data;

  const heroes = (player.heroes || []).filter(h => h.village === 'home' || !h.village).map(h => ({
    name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village
  }));
  const heroTotalLevel = heroes.reduce((sum, h) => sum + (h.level || 0), 0);
  const now = db.serverDate();

  await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).update({
    data: {
      playerName: player.name || '',
      townHallLevel: player.townHallLevel || 0,
      trophies: player.trophies || 0,
      expLevel: player.expLevel || 0,
      clanTag: player.clan ? player.clan.tag : '',
      clanName: player.clan ? player.clan.name : '',
      role: player.role || '',
      warPreference: player.warPreference || '',
      heroes,
      heroTotalLevel,
      rawPlayerSnapshot: player,
      updatedAt: now,
      lastSyncAt: now
    }
  });

  return {
    ok: true,
    player: {
      playerName: player.name,
      townHallLevel: player.townHallLevel,
      trophies: player.trophies,
      heroTotalLevel,
      clanName: player.clan ? player.clan.name : ''
    }
  };
}

// ========== getPlayerFull ==========
// 返回 Clash API /players/{tag} 完整数据，供账号详情页使用

async function getPlayerFull(event, openid) {
  let playerTag = event.playerTag;

  // 如果未指定 playerTag，读取默认玩家
  if (!playerTag) {
    const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
    if (!settings.data || settings.data.length === 0 || !settings.data[0].defaultPlayerTag) {
      return { ok: false, reason: 'noDefaultPlayer', message: '请先绑定玩家账号' };
    }
    playerTag = settings.data[0].defaultPlayerTag;
  }

  const encoded = encodeTag(playerTag);
  const playerRes = await clashRequest(`/players/${encoded}`);
  if (!playerRes.ok) return playerRes;

  const player = playerRes.data;

  // 剥离敏感字段（防御性处理）
  delete player.token;
  delete player.apiToken;

  // 可选：同步更新绑定记录
  try {
    const heroes = (player.heroes || []).filter(h => h.village === 'home' || !h.village).map(h => ({
      name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village
    }));
    const heroTotalLevel = heroes.reduce((sum, h) => sum + (h.level || 0), 0);
    const now = db.serverDate();

    await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).update({
      data: {
        playerName: player.name || '',
        townHallLevel: player.townHallLevel || 0,
        trophies: player.trophies || 0,
        expLevel: player.expLevel || 0,
        clanTag: player.clan ? player.clan.tag : '',
        clanName: player.clan ? player.clan.name : '',
        role: player.role || '',
        warPreference: player.warPreference || '',
        heroes,
        heroTotalLevel,
        rawPlayerSnapshot: player,
        updatedAt: now,
        lastSyncAt: now
      }
    });
  } catch (e) {
    // 同步更新失败不影响主流程
    console.warn('getPlayerFull 同步更新绑定记录失败:', e.message);
  }

  return {
    ok: true,
    data: player,
    playerTag,
    updatedAt: Date.now()
  };
}
