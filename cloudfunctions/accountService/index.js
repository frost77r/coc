// accountService 云函数
// 玩家账号绑定管理

const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const PLAYER_COL = 'coc_player_bindings';
const SETTINGS_COL = 'coc_user_settings';
const API_CACHE_COL = 'coc_api_cache';
const PLAYER_FULL_TTL_MS = 10 * 60 * 1000;

// ========== 返回数据清洗 ==========

function sanitizePlayerRecord(record) {
  // 兼容老数据：没有 bindType 时根据 verified 判断
  const bindType = record.bindType || (record.verified ? 'bind' : 'follow');
  const canViewRankedDetail = record.verified === true && bindType === 'bind';

  const snapshot = record.rawPlayerSnapshot || {};
  
  // 优先取段位图标 (League Tier)， fallback 到基础联赛图标 (League)
  const leagueTierIcon = (snapshot.leagueTier && snapshot.leagueTier.iconUrls) 
    ? (snapshot.leagueTier.iconUrls.small || snapshot.leagueTier.iconUrls.large) 
    : '';
  const leagueIcon = (snapshot.league && snapshot.league.iconUrls) 
    ? (snapshot.league.iconUrls.small || snapshot.league.iconUrls.tiny) 
    : '';
    
  const leagueIconUrl = leagueTierIcon || leagueIcon;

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
    bindType,
    bindTypeText: bindType === 'bind' ? '已绑定' : '关注',
    canViewRankedDetail,
    isDefault: record.isDefault,
    updatedAt: record.updatedAt,
    lastSyncAt: record.lastSyncAt,
    leagueIconUrl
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
      case 'getPlayerBindingStatus': return await getPlayerBindingStatus(event, openid);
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
  let { playerTag, token, bindType } = event;
  if (!playerTag) return { ok: false, message: '请输入玩家标签' };

  // 规范化 bindType
  bindType = bindType === 'bind' ? 'bind' : 'follow';

  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;
  const encoded = encodeTag(playerTag);

  // 1. 获取玩家资料
  const playerRes = await clashRequest(`/players/${encoded}`);
  if (!playerRes.ok) return playerRes;
  const player = playerRes.data;

  // 2. 根据 bindType 处理验证
  let verified = false;
  let verifyStatus = '未验证';

  if (bindType === 'bind') {
    // 绑定账号：必须验证 Token
    if (!token || !token.trim()) {
      return { ok: false, message: '绑定账号需要填写 API Token' };
    }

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
        return { ok: false, message: 'API Token 验证失败，无法绑定账号' };
      }
    } else {
      return { ok: false, message: 'API Token 验证失败，无法绑定账号' };
    }
  } else {
    // 关注账号：不需要验证
    verified = false;
    verifyStatus = '未验证';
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

  const canViewRankedDetail = verified && bindType === 'bind';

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
    bindType,
    canViewRankedDetail,
    rawPlayerSnapshot: player,
    updatedAt: now,
    lastSyncAt: now
  };

  let recordId;
  if (existing.data && existing.data.length > 0) {
    const existingRecord = existing.data[0];

    // 防止降级：已认证绑定账号不能被关注账号覆盖
    if (existingRecord.verified === true && existingRecord.bindType === 'bind' && bindType === 'follow') {
      return { ok: false, message: '该账号已认证绑定，如需取消请先删除后重新添加' };
    }

    await db.collection(PLAYER_COL).doc(existingRecord._id).update({ data: record });
    recordId = existingRecord._id;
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
  let { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };
  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;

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
  let { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };
  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;

  await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).remove();

  const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
  if (settings.data && settings.data.length > 0 && settings.data[0].defaultPlayerTag === playerTag) {
    const remaining = await db.collection(PLAYER_COL)
      .where({ _openid: openid })
      .orderBy('isDefault', 'desc')
      .orderBy('updatedAt', 'desc')
      .limit(1)
      .get();
    const newDefault = (remaining.data && remaining.data.length > 0) ? remaining.data[0].playerTag : '';
    await db.collection(SETTINGS_COL).doc(settings.data[0]._id).update({
      data: { defaultPlayerTag: newDefault, updatedAt: db.serverDate() }
    });
  }

  return { ok: true };
}

// ========== getPlayerBindingStatus ==========

async function getPlayerBindingStatus(event, openid) {
  let { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };
  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;

  const res = await db.collection(PLAYER_COL).where({
    _openid: openid,
    playerTag
  }).limit(1).get();

  if (!res.data || res.data.length === 0) {
    return {
      ok: true,
      exists: false,
      isBound: false,
      isFollowed: false,
      verified: false,
      bindType: ''
    };
  }

  const record = res.data[0];
  const bindType = record.bindType || (record.verified ? 'bind' : 'follow');
  const verified = record.verified === true;
  const isBound = bindType === 'bind' && verified;
  const isFollowed = bindType === 'follow';

  return {
    ok: true,
    exists: true,
    isBound,
    isFollowed,
    verified,
    bindType,
    player: sanitizePlayerRecord(record)
  };
}

// ========== syncPlayer ==========

async function syncPlayer(event, openid) {
  let { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };
  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;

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

async function getPlayerFull(event, openid) {
  let playerTag = event.playerTag;
  const forceRefresh = !!(event && (event.forceRefresh || event.noCache));

  if (!playerTag) {
    const settings = await db.collection(SETTINGS_COL).where({ _openid: openid }).get();
    if (!settings.data || settings.data.length === 0 || !settings.data[0].defaultPlayerTag) {
      return { ok: false, reason: 'noDefaultPlayer', message: '请先绑定玩家账号' };
    }
    playerTag = settings.data[0].defaultPlayerTag;
  }

  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;

  const cacheKey = makePlayerFullCacheKey(playerTag);
  const cached = await readApiCache(cacheKey);
  if (!forceRefresh && cached && cached.expiresAtMs > Date.now() && cached.payload) {
    return cached.payload;
  }

  const encoded = encodeTag(playerTag);
  const playerRes = await clashRequest(`/players/${encoded}`);
  if (!playerRes.ok) {
    if (cached && cached.payload) {
      console.warn(`[player-full-cache-fallback] tag=${playerTag}`);
      return cached.payload;
    }
    return playerRes;
  }

  const player = playerRes.data;

  delete player.token;
  delete player.apiToken;

  const responsePayload = {
    ok: true,
    data: player,
    playerTag,
    updatedAt: Date.now()
  };

  await writeApiCache(cacheKey, 'accountService:getPlayerFull', responsePayload, PLAYER_FULL_TTL_MS);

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
    console.warn('getPlayerFull 同步更新绑定记录失败:', e.message);
  }

  return responsePayload;
}

function makePlayerFullCacheKey(playerTag) {
  return `accountService:getPlayerFull:${playerTag}`;
}

function makeApiCacheDocId(cacheKey) {
  return crypto.createHash('sha1').update(cacheKey).digest('hex');
}

async function readApiCache(cacheKey) {
  try {
    const docId = makeApiCacheDocId(cacheKey);
    const res = await db.collection(API_CACHE_COL).doc(docId).get();
    return (res && res.data) ? res.data : null;
  } catch (err) {
    return null;
  }
}

async function writeApiCache(cacheKey, action, payload, ttlMs) {
  try {
    const now = Date.now();
    const docId = makeApiCacheDocId(cacheKey);
    await db.collection(API_CACHE_COL).doc(docId).set({
      data: {
        cacheKey,
        action,
        payload,
        fetchedAtMs: now,
        expiresAtMs: now + ttlMs,
        updatedAt: db.serverDate()
      }
    });
  } catch (err) {
    console.warn(`[api-cache-write-failed] action=${action} key=${cacheKey}`, err.message);
  }
}
