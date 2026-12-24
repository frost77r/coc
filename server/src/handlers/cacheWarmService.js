'use strict';
const crypto = require('node:crypto');
const { getDb } = require('../db');
const { encodeTag, clashRequest } = require('../clashClient');
const config = require('../config');
const CACHE_COL = 'coc_api_cache';
const ACTIONS = ['warmHotData', 'health'];
const MAX_INPUT_TAGS = 100;
const MAX_TAG_LENGTH = 16;
const TAG_PATTERN = /^#[0289PYLQGRJCUV]{3,15}$/;

const TTL = {
  minute: 60 * 1000,
  fiveMinutes: 5 * 60 * 1000,
  tenMinutes: 10 * 60 * 1000,
  sixHours: 6 * 60 * 60 * 1000
};

async function cacheWarmService(ctx) {
  const event = ctx.data || {};
  const action = ctx.action || 'warmHotData';

  try {
    switch (action) {
      case 'warmHotData':
        return await warmHotData(event || {});
      case 'health':
        return {
          ok: true,
          service: 'cacheWarmService',
          cacheCollection: CACHE_COL,
          proxyEnabled: !!config.cocProxyBaseUrl,
          proxyBaseLength: config.cocProxyBaseUrl.length
        };
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cacheWarmService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}

async function warmHotData(event) {
  const startedAt = Date.now();
  const playerLimit = clampInt(event.playerLimit, 20, 0, 100);
  const clanLimit = clampInt(event.clanLimit, 20, 0, 100);
  const eventClanLimit = clampInt(event.eventClanLimit, 20, 0, 100);
  const concurrency = clampInt(event.concurrency, 4, 1, 10);
  const includeLeagueHistory = event.includeLeagueHistory !== false;
  const includeClanStatus = event.includeClanStatus !== false;

  const playerTagInput = normalizeTagList(event.playerTags);
  const clanTagInput = normalizeTagList(event.clanTags);
  const playerTags = uniqueTags([
    ...(await loadHotPlayerTags(playerLimit)),
    ...playerTagInput.tags
  ]);

  const clanTags = uniqueTags([
    ...(await loadHotClanTags(clanLimit)),
    ...(await loadOpenEventClanTags(eventClanLimit)),
    ...clanTagInput.tags
  ]);

  const playerResults = await mapWithConcurrency(playerTags, concurrency, async (tag) => {
    return await warmPlayer(tag, { includeLeagueHistory });
  });

  const clanResults = await mapWithConcurrency(clanTags, concurrency, async (tag) => {
    return await warmClan(tag, { includeClanStatus });
  });

  return {
    ok: true,
    action: 'warmHotData',
    startedAt,
    finishedAt: Date.now(),
    durationMs: Date.now() - startedAt,
    playerTags,
    clanTags,
    inputFeedback: {
      playerTags: playerTagInput.feedback,
      clanTags: clanTagInput.feedback
    },
    playerSummary: summarizeResults(playerResults),
    clanSummary: summarizeResults(clanResults)
  };
}

async function loadHotPlayerTags(limit) {
  if (limit <= 0) return [];
  try {
    return getDb().prepare('SELECT playerTag FROM coc_player_bindings ORDER BY updated_at DESC LIMIT ?').all(limit).map((item) => item.playerTag).filter(Boolean);
  } catch (err) {
    console.warn('loadHotPlayerTags failed:', err.message);
    return [];
  }
}

async function loadHotClanTags(limit) {
  if (limit <= 0) return [];
  try {
    return getDb().prepare('SELECT clanTag FROM coc_clan_bindings ORDER BY updated_at DESC LIMIT ?').all(limit).map((item) => item.clanTag).filter(Boolean);
  } catch (err) {
    console.warn('loadHotClanTags failed:', err.message);
    return [];
  }
}

async function loadOpenEventClanTags(limit) {
  if (limit <= 0) return [];
  try {
    const rows = getDb().prepare("SELECT type, clanTags_json FROM cwl_events WHERE status='open' LIMIT ?").all(Math.max(limit, 50));
    const allTags = [];
    rows.forEach((item) => {
      if (item.type === 'monthly_cwl') {
        try { const tags = JSON.parse(item.clanTags_json || '[]'); if (Array.isArray(tags)) allTags.push(...tags); } catch { /* ignore malformed event data */ }
      }
    });
    return allTags.slice(0, limit);
  } catch (err) {
    console.warn('loadOpenEventClanTags failed:', err.message);
    return [];
  }
}

async function warmPlayer(playerTag, options = {}) {
  const playerRes = await clashRequest(`/players/${encodeTag(playerTag)}`);
  if (!playerRes.ok || !playerRes.data) {
    return {
      ok: false,
      tag: playerTag,
      scope: 'player',
      message: playerRes.message || '玩家数据预热失败'
    };
  }

  const player = sanitizePlayer(playerRes.data);
  const payload = {
    ok: true,
    data: player,
    playerTag,
    updatedAt: Date.now()
  };

  await Promise.all([
    writeCache(makeAccountPlayerFullKey(playerTag), 'accountService:getPlayerFull', payload, TTL.tenMinutes),
    writeCache(makeCocApiCacheKey('getPlayer', { tag: normalizeTag(playerTag) }), 'getPlayer', { ok: true, data: player }, TTL.tenMinutes)
  ]);

  const warmed = ['accountService:getPlayerFull', 'cocApiService:getPlayer'];

  if (options.includeLeagueHistory) {
    const historyRes = await clashRequest(`/players/${encodeTag(playerTag)}/leaguehistory`);
    if (historyRes.ok && historyRes.data) {
      await writeCache(
        makeCocApiCacheKey('getPlayerLeagueHistory', { tag: normalizeTag(playerTag) }),
        'getPlayerLeagueHistory',
        { ok: true, data: historyRes.data },
        TTL.sixHours
      );
      warmed.push('cocApiService:getPlayerLeagueHistory');
    }
  }

  return {
    ok: true,
    tag: playerTag,
    scope: 'player',
    warmed
  };
}

async function warmClan(clanTag, options = {}) {
  const warmed = [];

  const clanRes = await clashRequest(`/clans/${encodeTag(clanTag)}`);
  if (clanRes.ok && clanRes.data) {
    await writeCache(
      makeCocApiCacheKey('getClan', { tag: normalizeTag(clanTag) }),
      'getClan',
      { ok: true, data: clanRes.data },
      TTL.tenMinutes
    );
    warmed.push('cocApiService:getClan');
  }

  if (options.includeClanStatus) {
    const [warRes, groupRes] = await Promise.all([
      clashRequest(`/clans/${encodeTag(clanTag)}/currentwar`),
      clashRequest(`/clans/${encodeTag(clanTag)}/currentwar/leaguegroup`)
    ]);

    if (warRes.ok && warRes.data) {
      await writeCache(
        makeCocApiCacheKey('getCurrentWar', { tag: normalizeTag(clanTag) }),
        'getCurrentWar',
        { ok: true, data: warRes.data },
        TTL.minute
      );
      warmed.push('cocApiService:getCurrentWar');
    }

    if (groupRes.ok && groupRes.data) {
      await writeCache(
        makeCocApiCacheKey('getLeagueGroup', { tag: normalizeTag(clanTag) }),
        'getLeagueGroup',
        { ok: true, data: groupRes.data },
        TTL.minute
      );
      warmed.push('cocApiService:getLeagueGroup');
    }
  }

  if (!warmed.length) {
    return {
      ok: false,
      tag: clanTag,
      scope: 'clan',
      message: '部落数据预热失败'
    };
  }

  return {
    ok: true,
    tag: clanTag,
    scope: 'clan',
    warmed
  };
}

async function writeCache(cacheKey, action, payload, ttlMs) {
  const now = Date.now();
  getDb().prepare(`INSERT INTO coc_api_cache(cache_key, action, payload_json, fetched_at_ms, expires_at_ms, updated_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET action=excluded.action, payload_json=excluded.payload_json,
    fetched_at_ms=excluded.fetched_at_ms, expires_at_ms=excluded.expires_at_ms, updated_at=excluded.updated_at`)
    .run(cacheKey, action, JSON.stringify(payload), now, now + ttlMs, now);
}

function makeAccountPlayerFullKey(playerTag) {
  return `accountService:getPlayerFull:${normalizeTag(playerTag)}`;
}

function makeCocApiCacheKey(action, keyPayload) {
  return `${action}:${stableStringify(keyPayload)}`;
}

function makeCacheDocId(cacheKey) {
  return crypto.createHash('sha1').update(cacheKey).digest('hex');
}

function sanitizePlayer(player) {
  if (!player || typeof player !== 'object') return player;
  const next = { ...player };
  delete next.token;
  delete next.apiToken;
  return next;
}

function normalizeTag(tag) {
  if (!tag) return '';
  const raw = String(tag).trim().toUpperCase();
  return raw.startsWith('#') ? raw : `#${raw}`;
}

function normalizeTagList(list) {
  const feedback = { received: 0, accepted: 0, truncated: 0, rejected: 0, rejectedItems: [] };
  if (!Array.isArray(list)) return { tags: [], feedback };

  feedback.received = list.length;
  const tags = [];
  list.slice(0, MAX_INPUT_TAGS).forEach((item, index) => {
    const raw = String(item ?? '').trim().toUpperCase();
    const tag = raw.startsWith('#') ? raw : `#${raw}`;
    if (tag.length > MAX_TAG_LENGTH || !TAG_PATTERN.test(tag)) {
      feedback.rejected += 1;
      if (feedback.rejectedItems.length < 10) feedback.rejectedItems.push({ index, reason: '标签格式无效' });
      return;
    }
    tags.push(tag);
    feedback.accepted += 1;
  });
  feedback.truncated = Math.max(0, list.length - MAX_INPUT_TAGS);
  return { tags, feedback };
}

function uniqueTags(list) {
  const seen = new Set();
  const result = [];
  list.forEach((item) => {
    const tag = normalizeTag(item);
    if (!tag || seen.has(tag)) return;
    seen.add(tag);
    result.push(tag);
  });
  return result;
}

function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const keys = Object.keys(value).sort();
  const result = {};
  keys.forEach((key) => {
    if (value[key] !== undefined) {
      result[key] = sortValue(value[key]);
    }
  });
  return result;
}

function clampInt(value, fallback, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

function summarizeResults(results) {
  const summary = {
    total: results.length,
    success: 0,
    failed: 0,
    failedItems: []
  };

  results.forEach((item) => {
    if (item && item.ok) {
      summary.success += 1;
    } else {
      summary.failed += 1;
      summary.failedItems.push({
        tag: item && item.tag ? item.tag : '',
        message: item && item.message ? item.message : '未知失败'
      });
    }
  });

  return summary;
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let index = 0;

  async function run() {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      try {
        results[current] = await worker(items[current], current);
      } catch (err) {
        results[current] = {
          ok: false,
          tag: items[current],
          message: err.message || '执行失败'
        };
      }
    }
  }

  const runners = [];
  const size = Math.max(1, Math.min(concurrency, items.length || 1));
  for (let i = 0; i < size; i += 1) {
    runners.push(run());
  }
  await Promise.all(runners);
  return results;
}

module.exports = { cacheWarmService, ACTIONS };
