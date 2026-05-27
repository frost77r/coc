// clanService 云函数
// 部落绑定与管理
// 管理部落需要用户有已验证的首领/副首领绑定
// 关注部落无需特殊权限

const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const CLAN_COL = 'coc_clan_bindings';
const PLAYER_COL = 'coc_player_bindings';
const BASE_URL = 'https://api.clashofclans.com/v1';

// ========== Clash API 请求 ==========

function encodeTag(tag) {
  if (!tag) return '';
  tag = tag.trim();
  if (!tag.startsWith('#')) tag = '#' + tag;
  return encodeURIComponent(tag);
}

function clashRequest(path) {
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
      method: 'GET',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' },
      timeout: 15000
    };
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
        if (status === 403) {
          if ((body.reason || '').includes('invalidIp')) {
            resolve({ ok: false, message: 'Clash API Key IP 不匹配' });
            return;
          }
          resolve({ ok: false, message: '访问被拒绝' });
          return;
        }
        if (status === 404) { resolve({ ok: false, message: '部落标签不存在或格式错误' }); return; }
        resolve({ ok: false, message: body.message || `请求失败 (${status})` });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, message: '请求超时' }); });
    req.on('error', () => { resolve({ ok: false, message: '网络请求失败' }); });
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
      case 'bindClan': return await bindClan(event, openid);
      case 'followClan': return await followClan(event, openid);
      case 'listClans': return await listClans(openid);
      case 'removeClan': return await removeClan(event, openid);
      case 'syncClan': return await syncClan(event, openid);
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
    role: db.command.in(['leader', 'coLeader'])
  }).limit(1).get();

  if (!bindings.data || bindings.data.length === 0) {
    return { ok: false, message: '你不是该部落的首领或副首领，无法绑定管理。请先在村庄中绑定并验证你的玩家账号。' };
  }

  // 3. 写入部落绑定
  const now = db.serverDate();
  const record = {
    _openid: openid,
    clanTag: clan.tag,
    clanName: clan.name,
    type: 'manage',
    clanLevel: clan.clanLevel || 0,
    members: clan.members || 0,
    warLeague: clan.warLeague ? clan.warLeague.name : '',
    badgeUrl: (clan.badgeUrls && clan.badgeUrls.small) || '',
    updatedAt: now
  };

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

  return { ok: true, id: recordId, clan: record };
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
  const record = {
    _openid: openid,
    clanTag: clan.tag,
    clanName: clan.name,
    type: 'follow',
    clanLevel: clan.clanLevel || 0,
    members: clan.members || 0,
    warLeague: clan.warLeague ? clan.warLeague.name : '',
    badgeUrl: (clan.badgeUrls && clan.badgeUrls.small) || '',
    updatedAt: now
  };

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

  return { ok: true, id: recordId, clan: record };
}

// ========== listClans ==========

async function listClans(openid) {
  const result = await db.collection(CLAN_COL)
    .where({ _openid: openid })
    .orderBy('type', 'asc')
    .orderBy('updatedAt', 'desc')
    .get();

  return { ok: true, clans: result.data };
}

// ========== removeClan ==========

async function removeClan(event, openid) {
  const { clanTag } = event;
  if (!clanTag) return { ok: false, message: '缺少 clanTag' };

  await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).remove();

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

  await db.collection(CLAN_COL).where({
    _openid: openid, clanTag: clanTag
  }).update({
    data: {
      clanName: clan.name,
      clanLevel: clan.clanLevel || 0,
      members: clan.members || 0,
      warLeague: clan.warLeague ? clan.warLeague.name : '',
      badgeUrl: (clan.badgeUrls && clan.badgeUrls.small) || '',
      updatedAt: now
    }
  });

  return { ok: true, clan: { clanName: clan.name, clanLevel: clan.clanLevel, members: clan.members } };
}
