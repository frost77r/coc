'use strict';
/**
 * cocApiService 迁移实现：复刻原云函数 34 个 action 的路径/参数/缓存 TTL/返回形态。
 * 差异：缓存由 coc_api_cache 集合改为进程内存缓存（src/cache.js），重启即失；
 * Clash 请求经本机 coc-proxy（127.0.0.1:3000）转发，返回 {ok,data} 与原一致。
 */
const fs = require('node:fs');
const path = require('node:path');
const { encodeTag, buildPath, clashRequest } = require('../clashClient');
const cache = require('../cache');
const config = require('../config');

const ICON_MANIFEST = require('../../data/icon-manifest.json');
const ARMY_ID_MAP_FILE = path.resolve(__dirname, '../../data/army-id-map.json');

const ACTIONS = [
  'getPlayer', 'verifyToken', 'getPlayerBattleLog', 'getPlayerLeagueHistory',
  'getClan', 'getMembers', 'searchClans', 'getWarLog', 'getCurrentWar',
  'getLeagueGroup', 'getLeagueWar', 'getCapitalRaidSeasons', 'getLocations',
  'getLocation', 'getClanRankings', 'getPlayerRankings',
  'getBuilderBaseClanRankings', 'getBuilderBasePlayerRankings', 'getCapitalRankings',
  'getLeagues', 'getLeague', 'getLeagueSeasons', 'getLeagueSeason',
  'getWarLeagues', 'getWarLeague', 'getCapitalLeagues', 'getCapitalLeague',
  'getBuilderBaseLeagues', 'getBuilderBaseLeague', 'getClanLabels',
  'getPlayerLabels', 'getGoldPassSeason', 'getIconManifest', 'getArmyIdMap', 'health',
];

const TTL = {
  minute: 60 * 1000,
  fiveMinutes: 5 * 60 * 1000,
  tenMinutes: 10 * 60 * 1000,
  thirtyMinutes: 30 * 60 * 1000,
  hour: 60 * 60 * 1000,
  sixHours: 6 * 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
};

const page = (event) => ({ limit: event.limit, after: event.after, before: event.before });
const rankPath = (event, kind) => buildPath(`/locations/${event.locationId}/rankings/${kind}`, page(event));

const CACHE_SPECS = {
  getPlayer: { ttlMs: TTL.tenMinutes, key: (e) => ({ tag: normalizeTag(e.tag) }) },
  getPlayerBattleLog: { ttlMs: TTL.fiveMinutes, key: (e) => ({ tag: normalizeTag(e.tag || e.playerTag) }) },
  getPlayerLeagueHistory: { ttlMs: TTL.sixHours, key: (e) => ({ tag: normalizeTag(e.tag || e.playerTag) }) },
  getClan: { ttlMs: TTL.tenMinutes, key: (e) => ({ tag: normalizeTag(e.tag) }) },
  getMembers: { ttlMs: TTL.fiveMinutes, key: (e) => pick(e, ['tag', 'limit', 'after', 'before'], { tag: normalizeTag(e.tag) }) },
  searchClans: { ttlMs: TTL.tenMinutes, key: (e) => pick(e, ['name', 'warFrequency', 'locationId', 'minMembers', 'maxMembers', 'minClanPoints', 'minClanLevel', 'labelIds', 'limit', 'after', 'before']) },
  getWarLog: { ttlMs: TTL.tenMinutes, key: (e) => pick(e, ['tag', 'limit', 'after', 'before'], { tag: normalizeTag(e.tag) }) },
  getCurrentWar: { ttlMs: TTL.minute, key: (e) => ({ tag: normalizeTag(e.tag) }) },
  getLeagueGroup: { ttlMs: TTL.minute, key: (e) => ({ tag: normalizeTag(e.tag) }) },
  getLeagueWar: { ttlMs: TTL.minute, key: (e) => ({ warTag: normalizeTag(e.warTag) }) },
  getCapitalRaidSeasons: { ttlMs: TTL.thirtyMinutes, key: (e) => pick(e, ['tag', 'limit', 'after', 'before'], { tag: normalizeTag(e.tag) }) },
  getLocations: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getLocation: { ttlMs: TTL.day, key: (e) => ({ locationId: e.locationId || '' }) },
  getClanRankings: { ttlMs: TTL.thirtyMinutes, key: (e) => pick(e, ['locationId', 'limit', 'after', 'before']) },
  getPlayerRankings: { ttlMs: TTL.thirtyMinutes, key: (e) => pick(e, ['locationId', 'limit', 'after', 'before']) },
  getBuilderBaseClanRankings: { ttlMs: TTL.thirtyMinutes, key: (e) => pick(e, ['locationId', 'limit', 'after', 'before']) },
  getBuilderBasePlayerRankings: { ttlMs: TTL.thirtyMinutes, key: (e) => pick(e, ['locationId', 'limit', 'after', 'before']) },
  getCapitalRankings: { ttlMs: TTL.thirtyMinutes, key: (e) => pick(e, ['locationId', 'limit', 'after', 'before']) },
  getLeagues: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getLeague: { ttlMs: TTL.day, key: (e) => ({ leagueId: e.leagueId || '' }) },
  getLeagueSeasons: { ttlMs: TTL.day, key: (e) => pick(e, ['leagueId', 'limit', 'after', 'before']) },
  getLeagueSeason: { ttlMs: TTL.sixHours, key: (e) => pick(e, ['leagueId', 'seasonId', 'limit', 'after', 'before']) },
  getWarLeagues: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getWarLeague: { ttlMs: TTL.day, key: (e) => ({ leagueId: e.leagueId || '' }) },
  getCapitalLeagues: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getCapitalLeague: { ttlMs: TTL.day, key: (e) => ({ leagueId: e.leagueId || '' }) },
  getBuilderBaseLeagues: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getBuilderBaseLeague: { ttlMs: TTL.day, key: (e) => ({ leagueId: e.leagueId || '' }) },
  getClanLabels: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getPlayerLabels: { ttlMs: TTL.day, key: (e) => pick(e, ['limit', 'after', 'before']) },
  getGoldPassSeason: { ttlMs: TTL.sixHours, key: () => ({ scope: 'current' }) },
  getIconManifest: { ttlMs: TTL.day, key: () => ({ scope: 'manifest-v5-village-levels-webp' }) },
  getArmyIdMap: { ttlMs: TTL.sixHours, key: () => ({ scope: 'army-id-map' }) },
};

async function cocApiService(ctx) {
  const event = ctx.data || {};
  const action = ctx.action;
  try {
    switch (action) {
      case 'getPlayer':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少玩家标签' };
          return clashRequest(`/players/${encodeTag(event.tag)}`);
        });
      case 'getPlayerBattleLog':
        return await requestWithCache(action, event, async () => {
          const targetTag = event.tag || event.playerTag;
          if (!targetTag) return { ok: false, message: '缺少玩家标签' };
          return clashRequest(`/players/${encodeTag(targetTag)}/battlelog`);
        });
      case 'getPlayerLeagueHistory':
        return await requestWithCache(action, event, async () => {
          const targetTag = event.tag || event.playerTag;
          if (!targetTag) return { ok: false, message: '缺少玩家标签' };
          return clashRequest(`/players/${encodeTag(targetTag)}/leaguehistory`);
        });
      case 'verifyToken': {
        const targetTag = event.tag || event.playerTag;
        if (!targetTag) return { ok: false, message: '缺少玩家标签' };
        if (!event.token) return { ok: false, message: '缺少 Token' };
        return clashRequest(`/players/${encodeTag(targetTag)}/verifytoken`, {
          method: 'POST',
          body: { token: event.token },
        });
      }
      case 'getClan':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return clashRequest(`/clans/${encodeTag(event.tag)}`);
        });
      case 'getMembers':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return clashRequest(buildPath(`/clans/${encodeTag(event.tag)}/members`, page(event)));
        });
      case 'searchClans':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/clans', {
          name: event.name,
          warFrequency: event.warFrequency,
          locationId: event.locationId,
          minMembers: event.minMembers,
          maxMembers: event.maxMembers,
          minClanPoints: event.minClanPoints,
          minClanLevel: event.minClanLevel,
          labelIds: event.labelIds,
          limit: event.limit,
          after: event.after,
          before: event.before,
        })));
      case 'getWarLog':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return clashRequest(buildPath(`/clans/${encodeTag(event.tag)}/warlog`, page(event)));
        });
      case 'getCurrentWar':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return clashRequest(`/clans/${encodeTag(event.tag)}/currentwar`);
        });
      case 'getLeagueGroup':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return clashRequest(`/clans/${encodeTag(event.tag)}/currentwar/leaguegroup`);
        });
      case 'getLeagueWar':
        return await requestWithCache(action, event, async () => {
          if (!event.warTag) return { ok: false, message: '缺少 warTag' };
          return clashRequest(`/clanwarleagues/wars/${encodeTag(event.warTag)}`);
        });
      case 'getCapitalRaidSeasons':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return clashRequest(buildPath(`/clans/${encodeTag(event.tag)}/capitalraidseasons`, page(event)));
        });
      case 'getLocations':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/locations', page(event))));
      case 'getLocation':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return clashRequest(`/locations/${event.locationId}`);
        });
      case 'getClanRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return clashRequest(rankPath(event, 'clans'));
        });
      case 'getPlayerRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return clashRequest(rankPath(event, 'players'));
        });
      case 'getBuilderBaseClanRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return clashRequest(rankPath(event, 'clans-builder-base'));
        });
      case 'getBuilderBasePlayerRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return clashRequest(rankPath(event, 'players-builder-base'));
        });
      case 'getCapitalRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return clashRequest(rankPath(event, 'capitals'));
        });
      case 'getLeagues':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/leagues', page(event))));
      case 'getLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return clashRequest(`/leagues/${event.leagueId}`);
        });
      case 'getLeagueSeasons':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return clashRequest(buildPath(`/leagues/${event.leagueId}/seasons`, page(event)));
        });
      case 'getLeagueSeason':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          if (!event.seasonId) return { ok: false, message: '缺少 seasonId' };
          return clashRequest(buildPath(`/leagues/${event.leagueId}/seasons/${event.seasonId}`, page(event)));
        });
      case 'getWarLeagues':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/warleagues', page(event))));
      case 'getWarLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return clashRequest(`/warleagues/${event.leagueId}`);
        });
      case 'getCapitalLeagues':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/capitalleagues', page(event))));
      case 'getCapitalLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return clashRequest(`/capitalleagues/${event.leagueId}`);
        });
      case 'getBuilderBaseLeagues':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/builderbaseleagues', page(event))));
      case 'getBuilderBaseLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return clashRequest(`/builderbaseleagues/${event.leagueId}`);
        });
      case 'getClanLabels':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/labels/clans', page(event))));
      case 'getPlayerLabels':
        return await requestWithCache(action, event, async () => clashRequest(buildPath('/labels/players', page(event))));
      case 'getGoldPassSeason':
        return await requestWithCache(action, event, async () => clashRequest('/goldpass/seasons/current'));
      case 'getIconManifest':
        return await requestWithCache(action, event, getIconManifest, { allowStaleOnError: true });
      case 'getArmyIdMap':
        return await requestWithCache(action, event, getArmyIdMap, { allowStaleOnError: true });
      case 'health':
        return {
          ok: true,
          service: 'cocApiService',
          cacheCollection: 'coc_api_cache', // SQLite 持久化加进程内 LRU
          cacheEntries: cache.size(),
          cacheableActions: Object.keys(CACHE_SPECS),
          proxyEnabled: !!config.cocProxyBaseUrl,
          proxyBaseLength: config.cocProxyBaseUrl.length,
          actions: ACTIONS,
        };
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cocApiService error:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}

const inFlightRequests = new Map();

async function requestWithCache(action, event, fetcher, options = {}) {
  const spec = CACHE_SPECS[action];
  if (!spec) return fetcher();

  const cacheKey = `${action}:${stableStringify(spec.key(event || {}))}`;
  const forceRefresh = !!(event && (event.forceRefresh || event.noCache));
  const now = Date.now();
  const cached = cache.get(cacheKey);

  if (cached && !forceRefresh && cached.expiresAtMs > now) {
    return withDebugCacheMeta(cached.payload, event, {
      hit: true, stale: false, cacheKey,
      fetchedAtMs: cached.fetchedAtMs, expiresAtMs: cached.expiresAtMs,
    });
  }

  let pending = inFlightRequests.get(cacheKey);
  const joinedInFlight = !!pending;
  if (!pending) {
    pending = Promise.resolve().then(fetcher);
    inFlightRequests.set(cacheKey, pending);
  }

  let fresh;
  try {
    fresh = await pending;
  } finally {
    if (inFlightRequests.get(cacheKey) === pending) inFlightRequests.delete(cacheKey);
  }

  if (fresh && fresh.ok) {
    if (!joinedInFlight) cache.set(cacheKey, fresh, spec.ttlMs);
    const result = joinedInFlight ? (cache.get(cacheKey)?.payload || fresh) : fresh;
    const resultCache = cache.get(cacheKey);
    return withDebugCacheMeta(result, event, {
      hit: joinedInFlight, stale: false, cacheKey,
      fetchedAtMs: resultCache?.fetchedAtMs || now,
      expiresAtMs: resultCache?.expiresAtMs || now + spec.ttlMs,
    });
  }

  if (cached && options.allowStaleOnError !== false) {
    console.warn(`[cache-fallback] action=${action} key=${cacheKey}`);
    return withDebugCacheMeta(cached.payload, event, {
      hit: true, stale: true, cacheKey,
      fetchedAtMs: cached.fetchedAtMs, expiresAtMs: cached.expiresAtMs,
    });
  }
  return fresh;
}

function withDebugCacheMeta(payload, event, meta) {
  if (!event || !event.debugCache || !payload || typeof payload !== 'object') return payload;
  return { ...payload, _cache: meta };
}

function normalizeTag(tag) {
  if (!tag) return '';
  const raw = String(tag).trim().toUpperCase();
  return raw.startsWith('#') ? raw : `#${raw}`;
}

function pick(source, fields, overrides = {}) {
  const result = {};
  fields.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(overrides, field)) {
      result[field] = overrides[field];
    } else if (source && source[field] !== undefined) {
      result[field] = source[field];
    }
  });
  return result;
}

function stableStringify(value) {
  return JSON.stringify(sortValue(value));
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  const result = {};
  Object.keys(value).sort().forEach((key) => {
    if (value[key] !== undefined) result[key] = sortValue(value[key]);
  });
  return result;
}

async function getIconManifest() {
  return { ok: true, data: ICON_MANIFEST };
}

async function getArmyIdMap() {
  try {
    const raw = fs.readFileSync(ARMY_ID_MAP_FILE, 'utf8');
    return { ok: true, data: JSON.parse(raw) };
  } catch (err) {
    return { ok: false, softFail: true, message: '读取单位字典失败' };
  }
}

module.exports = { cocApiService, ACTIONS };
