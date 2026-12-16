'use strict';

const { getDb } = require('../db');
const { encodeTag, clashRequest } = require('../clashClient');

const parse = (value, fallback) => { try { return value == null ? fallback : JSON.parse(value); } catch { return fallback; } };
const database = () => typeof getDb === 'function' ? getDb() : getDb;

function savePlayerInfo(player) {
  const db = database(), time = Date.now(), tag = player.tag;
  if (!tag) return;
  const name = player.name || '未知玩家';
  db.prepare(`INSERT INTO player_info(playerTag,playerName,payload_json,fetched_at_ms,created_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(playerTag) DO UPDATE SET playerName=excluded.playerName,payload_json=excluded.payload_json,fetched_at_ms=excluded.fetched_at_ms,updated_at=excluded.updated_at`)
    .run(tag, name, JSON.stringify(player), time, time, time);
}

async function syncRankLogs(event) {
  let playerTag = String(event.playerTag || '').trim();
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };
  if (!playerTag.startsWith('#')) playerTag = `#${playerTag}`;
  const suffix = event.forceRefresh ? `?refresh=${Date.now()}` : '';
  const response = await clashRequest(`/players/${encodeTag(playerTag)}/battlelog${suffix}`);
  if (!response.ok) return response;
  const items = Array.isArray(response.data?.items) ? response.data.items : [];
  const ranked = items.filter(item => item.battleType === 'ranked' || item.battleType === 'legend');
  if (!ranked.length) return { ok: true, data: [] };

  const tags = [...new Set(ranked.map(item => item.opponentPlayerTag).filter(Boolean))];
  const db = database(), players = new Map();
  for (let i = 0; i < tags.length; i += 50) {
    const batch = tags.slice(i, i + 50);
    const placeholders = batch.map(() => '?').join(',');
    const rows = db.prepare(`SELECT playerTag,playerName,payload_json FROM player_info WHERE playerTag IN (${placeholders})`).all(...batch);
    for (const row of rows) players.set(row.playerTag, { ...parse(row.payload_json, {}), playerName: row.playerName });
  }
  const missing = tags.filter(tag => !players.has(tag));
  for (let i = 0; i < missing.length; i += 10) {
    await Promise.all(missing.slice(i, i + 10).map(async tag => {
      try {
        const res = await clashRequest(`/players/${encodeTag(tag)}`);
        if (res.ok && res.data) { savePlayerInfo(res.data); players.set(res.data.tag || tag, res.data); }
      } catch (err) { console.warn(`获取缺失玩家 ${tag} 失败:`, err.message); }
    }));
  }

  const now = Date.now(), output = [];
  const findExisting = db.prepare('SELECT id,payload_json FROM rank_logs WHERE playerTag=?');
  const insert = db.prepare('INSERT INTO rank_logs(playerTag,season,payload_json,created_at,updated_at) VALUES(?,?,?,?,?)');
  const update = db.prepare('UPDATE rank_logs SET payload_json=?,updated_at=? WHERE id=?');
  const tx = db.transaction(rows => {
    rows.forEach(({ item, index, rankData, logId, timestamp }) => {
      const existing = findExisting.all(playerTag).find(row => parse(row.payload_json, {}).logId === logId);
      const payload = { logId, playerTag, rankData, timestamp };
      if (existing) update.run(JSON.stringify(payload), now, existing.id);
      else insert.run(playerTag, '', JSON.stringify(payload), now, now);
      output.push(payload);
    });
  });
  const rows = ranked.map((item, index) => {
    const opponent = players.get(item.opponentPlayerTag) || {};
    const rankData = { ...item, opponentName: opponent.playerName || opponent.name || '', opponentClanName: opponent.clanName || opponent.clan?.name || '', opponentClanIcon: opponent.clanBadge || opponent.clan?.badgeUrls?.small || opponent.clan?.badgeUrls?.medium || '' };
    const direction = item.attack ? 'atk' : 'def';
    const logId = `${playerTag}_${item.opponentPlayerTag}_${direction}_${item.stars || 0}_${item.destructionPercentage || 0}`;
    return { item, index, rankData, logId, timestamp: now - index * 1000 };
  });
  tx(rows);
  return { ok: true, data: output };
}

async function rankService(ctx) {
  const event = ctx.data || {};
  try {
    if (ctx.action === 'health') return { ok: true, service: 'rankService' };
    if (ctx.action === 'syncRankLogs') return await syncRankLogs(event);
    return { ok: false, message: `未知 action: ${ctx.action}` };
  } catch (err) {
    console.error('rankService 异常:', err);
    return { ok: false, message: err.message || '服务异常，请稍后重试' };
  }
}
module.exports = { rankService };
