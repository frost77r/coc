'use strict';

/**
 * 传奇杯热门流派榜服务（metaArmyService）
 * - getHotArmies：匿名只读 + 30 分钟内存缓存；仅返回真实采样的实时榜，尚未采样时返回空状态（不造假参考榜）。
 * - syncHotArmies：仅内部定时脚本调用（ctx.internal === true），低并发抓取全球前 N 名传奇杯对战日志，
 *   聚合写入 SQLite meta_army_snapshots，适配 1.6GB 内存服务器。
 */
const { getDb, now, json, parseJson } = require('../db');
const { clashRequest } = require('../clashClient');
const cache = require('../cache');
const config = require('../config');
const { aggregateMetaArmies, getArchetypeDisplay } = require('../metaArmyClassifier');

const SNAPSHOT_KEY = 'legend_global_hot_armies';
const CACHE_TTL_MS = 30 * 60 * 1000;
const ACTIONS = ['getHotArmies', 'syncHotArmies', 'health'];

function formatDateShanghai(offsetDays = 0) {
  const dt = new Date(Date.now() + offsetDays * 86400000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchLegendDayBattleLog(playerTag, dayKey) {
  const encoded = encodeURIComponent(playerTag.startsWith('#') ? playerTag : `#${playerTag}`);
  try {
    const headers = { Accept: 'application/json' };
    if (config.clashKingToken) headers.Authorization = `Bearer ${config.clashKingToken}`;
    const resp = await fetch(`https://api.clashk.ing/v2/player/${encoded}/legend/${encodeURIComponent(dayKey)}/battlelog`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

function normalizeSnapshotDisplay(snap) {
  if (!snap || !Array.isArray(snap.rankings)) return snap;
  return {
    ...snap,
    rankings: snap.rankings.map((item) => {
      const meta = item && getArchetypeDisplay(item.id);
      if (!meta) return item;
      return {
        ...item,
        name: meta.name,
        tags: meta.tags,
        iconType: meta.iconType || item.iconType,
        iconName: meta.iconName || item.iconName,
      };
    }),
  };
}

function readLatestSnapshot() {
  const row = getDb()
    .prepare('SELECT snapshot_key, source, sample_date, players_sampled, battles_analyzed, payload_json, updated_at FROM meta_army_snapshots WHERE snapshot_key = ?')
    .get(SNAPSHOT_KEY);
  if (!row) return null;
  const payload = parseJson(row.payload_json, null);
  if (!payload || !Array.isArray(payload.rankings) || payload.rankings.length === 0) return null;
  return normalizeSnapshotDisplay({
    source: row.source || 'live',
    sampleDate: row.sample_date,
    playersSampled: Number(row.players_sampled || 0),
    totalBattles: Number(row.battles_analyzed || payload.totalBattles || 0),
    updatedAt: Number(row.updated_at || 0),
    rankings: payload.rankings,
  });
}

function saveSnapshot(snapshot) {
  const ts = now();
  getDb()
    .prepare(`INSERT INTO meta_army_snapshots (snapshot_key, source, sample_date, players_sampled, battles_analyzed, payload_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(snapshot_key) DO UPDATE SET
        source = excluded.source,
        sample_date = excluded.sample_date,
        players_sampled = excluded.players_sampled,
        battles_analyzed = excluded.battles_analyzed,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at`)
    .run(
      SNAPSHOT_KEY,
      snapshot.source || 'live',
      snapshot.sampleDate || formatDateShanghai(0),
      Number(snapshot.playersSampled || 0),
      Number(snapshot.totalBattles || 0),
      json({ totalBattles: snapshot.totalBattles, rankings: snapshot.rankings }, {}),
      ts,
      ts,
    );
  cache.del(`metaArmy:${SNAPSHOT_KEY}`);
}

async function getHotArmies(event) {
  const cacheKey = `metaArmy:${SNAPSHOT_KEY}`;
  if (!event.forceRefresh) {
    const cached = cache.get(cacheKey);
    const cachedPayload = cached && typeof cached === 'object' && 'payload' in cached ? cached.payload : cached;
    const notExpired = !cached || !cached.expiresAtMs || cached.expiresAtMs > Date.now();
    if (cachedPayload && notExpired && Array.isArray(cachedPayload.rankings) && cachedPayload.rankings.length > 0) {
      return { ok: true, data: normalizeSnapshotDisplay(cachedPayload), cached: true };
    }
  }

  let data = null;
  try {
    data = readLatestSnapshot();
  } catch (err) {
    console.warn('metaArmyService readLatestSnapshot failed:', err.message);
  }

  if (!data) {
    return {
      ok: true,
      data: {
        source: 'empty',
        sampleDate: '',
        playersSampled: 0,
        totalBattles: 0,
        updatedAt: 0,
        rankings: [],
      },
      cached: false,
    };
  }

  cache.set(cacheKey, data, CACHE_TTL_MS);
  return { ok: true, data, cached: false };
}

/**
 * 内部离线定时采样任务：抓取全球传奇杯 Top N 玩家近 2 日进攻与防守日志（均含真实高杯进攻 shareCode），低并发聚合写入 SQLite
 */
async function syncHotArmies(event) {
  const playerLimit = Math.min(120, Math.max(10, Number(event.playerLimit) || 80));
  const concurrency = Math.min(3, Math.max(1, Number(event.concurrency) || 2));
  const delayMs = Math.max(100, Number(event.delayMs) || 250);
  const days = [formatDateShanghai(0), formatDateShanghai(-1)];

  const rankRes = await clashRequest(`/locations/global/rankings/players?limit=${playerLimit}`);
  if (!rankRes || !rankRes.ok || !rankRes.data || !Array.isArray(rankRes.data.items)) {
    return { ok: false, message: (rankRes && rankRes.message) || '拉取全球传奇榜失败' };
  }

  const tags = rankRes.data.items
    .map((item) => item && item.tag)
    .filter(Boolean)
    .slice(0, playerLimit);

  const battles = [];
  let playersSampled = 0;
  let apiOkCount = 0;
  let apiFailCount = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < tags.length) {
      const idx = cursor++;
      const tag = tags[idx];
      let gotAny = false;
      for (const dayKey of days) {
        const raw = await fetchLegendDayBattleLog(tag, dayKey);
        if (!raw) {
          apiFailCount += 1;
          await sleep(delayMs);
          continue;
        }
        apiOkCount += 1;
        const attacks = Array.isArray(raw.attacks) ? raw.attacks : [];
        const defenses = Array.isArray(raw.defenses) ? raw.defenses : [];
        if (attacks.length > 0 || defenses.length > 0) gotAny = true;

        for (const atk of attacks) {
          if (!atk || !atk.shareCode) continue;
          const oppTag = (atk.opponent && atk.opponent.tag) || '';
          const tStr = String(atk.time || '');
          battles.push({
            battleKey: `${tag}>${oppTag}|${tStr}|${atk.stars}|${atk.destructionPercentage}`,
            shareCode: atk.shareCode,
            stars: atk.stars,
            destructionPercentage: atk.destructionPercentage,
          });
        }
        // 防守记录里的 shareCode 同样是高分段对手打出来的真实进攻配兵，统一按 攻方>守方 去重，样本翻倍零额外请求
        for (const def of defenses) {
          if (!def || !def.shareCode) continue;
          const attackerTag = (def.opponent && def.opponent.tag) || '';
          const tStr = String(def.time || '');
          battles.push({
            battleKey: `${attackerTag}>${tag}|${tStr}|${def.stars}|${def.destructionPercentage}`,
            shareCode: def.shareCode,
            stars: def.stars,
            destructionPercentage: def.destructionPercentage,
          });
        }
        await sleep(delayMs);
      }
      if (gotAny) playersSampled += 1;
    }
  }

  const workers = [];
  for (let i = 0; i < concurrency; i++) workers.push(worker());
  await Promise.all(workers);

  const agg = aggregateMetaArmies(battles);
  if (agg.totalBattles < 20) {
    return {
      ok: false,
      message: `有效对局样本不足（请求成功 ${apiOkCount} 次 / 失败 ${apiFailCount} 次，有效场次 ${agg.totalBattles}），保留旧快照`,
      playersSampled,
      battlesAnalyzed: agg.totalBattles,
    };
  }

  const snapshot = {
    source: 'live',
    sampleDate: days[0],
    playersSampled,
    totalBattles: agg.totalBattles,
    rankings: agg.rankings.slice(0, 12),
  };
  saveSnapshot(snapshot);

  return {
    ok: true,
    playersSampled,
    battlesAnalyzed: agg.totalBattles,
    archetypeCount: snapshot.rankings.length,
    sampleDate: snapshot.sampleDate,
  };
}

async function metaArmyService(ctx) {
  const action = ctx.action;
  const event = ctx.data || {};
  if (!ACTIONS.includes(action)) {
    return { ok: false, message: `未知 action: ${action}` };
  }
  if (action === 'health') {
    const snap = (() => { try { return readLatestSnapshot(); } catch { return null; } })();
    return {
      ok: true,
      service: 'metaArmyService',
      hasLiveSnapshot: !!(snap && snap.source === 'live'),
      totalBattles: snap ? snap.totalBattles : 0,
      sampleDate: snap ? snap.sampleDate : null,
    };
  }
  if (action === 'getHotArmies') {
    return await getHotArmies(event);
  }
  if (action === 'syncHotArmies') {
    if (!ctx.internal) {
      const err = new Error('仅允许内部定时任务触发');
      err.status = 403;
      throw err;
    }
    return await syncHotArmies(event);
  }
  return { ok: false, message: `未知 action: ${action}` };
}

module.exports = {
  metaArmyService,
  saveSnapshot,
  readLatestSnapshot,
};
