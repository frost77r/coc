// accountService 云函数
// 玩家账号绑定管理

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const PLAYER_COL = 'coc_player_bindings';
const SETTINGS_COL = 'coc_user_settings';

// ========== 内部 Clash API 请求（复用 cocApiService 逻辑） ==========
const https = require('https');
const BASE_URL = 'https://api.clashofclans.com/v1';

function encodeTag(tag) {
  if (!tag) return '';
  tag = tag.trim();
  if (!tag.startsWith('#')) tag = '#' + tag;
  return encodeURIComponent(tag);
}

function clashRequest(path, options = {}) {
  return new Promise((resolve) => {
    const apiKey = process.env.COC_API_KEY;
    if (!apiKey) {
      resolve({ ok: false, message: '后端未配置 COC_API_KEY 环境变量' });
      return;
    }
    const url = new URL(`${BASE_URL}${path}`);
    const reqOptions = {
      hostname: url.hostname, port: 443,
      path: url.pathname + url.search,
      method: options.method || 'GET',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' },
      timeout: 15000
    };
    if (options.body) {
      const bodyStr = JSON.stringify(options.body);
      reqOptions.headers['Content-Type'] = 'application/json';
      reqOptions.headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }
    const req = https.request(reqOptions, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        const status = res.statusCode;
        if (status === 200) {
          try { resolve({ ok: true, data: JSON.parse(raw) }); }
          catch (e) { resolve({ ok: false, message: 'API 返回数据解析失败' }); }
          return;
        }
        let body = {};
        try { body = JSON.parse(raw); } catch (e) {}
        const reason = body.reason || '';
        const message = body.message || '';
        if (status === 403) {
          if (reason.includes('invalidIp')) {
            resolve({ ok: false, status: 403, reason: 'invalidIp', message: 'Clash API Key IP 不匹配' });
            return;
          }
          resolve({ ok: false, status: 403, reason, message: message || '访问被拒绝' });
          return;
        }
        if (status === 404) { resolve({ ok: false, status: 404, message: '标签不存在或格式错误' }); return; }
        resolve({ ok: false, status, message: message || `请求失败 (${status})` });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, message: '请求超时' }); });
    req.on('error', (err) => { resolve({ ok: false, message: '网络请求失败' }); });
    if (options.body) req.write(JSON.stringify(options.body));
    req.end();
  });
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
    // 第一个账号自动设为默认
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

  return { ok: true, id: recordId, player: record };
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

  return { ok: true, players: result.data, defaultPlayerTag: defaultTag };
}

// ========== setDefaultPlayer ==========
async function setDefaultPlayer(event, openid) {
  const { playerTag } = event;
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };

  const now = db.serverDate();

  // 先把所有绑定设为非默认
  await db.collection(PLAYER_COL).where({ _openid: openid }).update({
    data: { isDefault: false }
  });

  // 设为目标为默认
  await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).update({
    data: { isDefault: true }
  });

  // 更新 settings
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

  // 删除绑定
  await db.collection(PLAYER_COL).where({ _openid: openid, playerTag }).remove();

  // 如果删除的是默认账号，自动设置剩余第一个为默认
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

  return { ok: true, player: { playerName: player.name, townHallLevel: player.townHallLevel, heroTotalLevel } };
}
