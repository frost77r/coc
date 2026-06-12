const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const https = require('https');
const { encodeTag, buildPath, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const CACHE_COLLECTION = 'coc_api_cache';
const ICON_MANIFEST_URL = 'https://636f-coc-d8gwox6bb6b09df4d-1437340589.tcb.qcloud.la/coc-icons/v1/manifest.json';

const ACTIONS = [
  'getPlayer',
  'verifyToken',
  'getPlayerBattleLog',
  'getPlayerLeagueHistory',
  'getClan',
  'getMembers',
  'searchClans',
  'getWarLog',
  'getCurrentWar',
  'getLeagueGroup',
  'getLeagueWar',
  'getCapitalRaidSeasons',
  'getLocations',
  'getLocation',
  'getClanRankings',
  'getPlayerRankings',
  'getBuilderBaseClanRankings',
  'getBuilderBasePlayerRankings',
  'getCapitalRankings',
  'getLeagues',
  'getLeague',
  'getLeagueSeasons',
  'getLeagueSeason',
  'getWarLeagues',
  'getWarLeague',
  'getCapitalLeagues',
  'getCapitalLeague',
  'getBuilderBaseLeagues',
  'getBuilderBaseLeague',
  'getClanLabels',
  'getPlayerLabels',
  'getGoldPassSeason',
  'getIconManifest',
  'health'
];

const TTL = {
  minute: 60 * 1000,
  fiveMinutes: 5 * 60 * 1000,
  tenMinutes: 10 * 60 * 1000,
  thirtyMinutes: 30 * 60 * 1000,
  hour: 60 * 60 * 1000,
  sixHours: 6 * 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000
};

const CACHE_SPECS = {
  getPlayer: { ttlMs: TTL.tenMinutes, key: (event) => ({ tag: normalizeTag(event.tag) }) },
  getPlayerBattleLog: { ttlMs: TTL.fiveMinutes, key: (event) => ({ tag: normalizeTag(event.tag || event.playerTag) }) },
  getPlayerLeagueHistory: { ttlMs: TTL.sixHours, key: (event) => ({ tag: normalizeTag(event.tag || event.playerTag) }) },
  getClan: { ttlMs: TTL.tenMinutes, key: (event) => ({ tag: normalizeTag(event.tag) }) },
  getMembers: { ttlMs: TTL.fiveMinutes, key: (event) => pick(event, ['tag', 'limit', 'after', 'before'], { tag: normalizeTag(event.tag) }) },
  searchClans: {
    ttlMs: TTL.tenMinutes,
    key: (event) => pick(event, [
      'name', 'warFrequency', 'locationId', 'minMembers', 'maxMembers',
      'minClanPoints', 'minClanLevel', 'labelIds', 'limit', 'after', 'before'
    ])
  },
  getWarLog: { ttlMs: TTL.tenMinutes, key: (event) => pick(event, ['tag', 'limit', 'after', 'before'], { tag: normalizeTag(event.tag) }) },
  getCurrentWar: { ttlMs: TTL.minute, key: (event) => ({ tag: normalizeTag(event.tag) }) },
  getLeagueGroup: { ttlMs: TTL.minute, key: (event) => ({ tag: normalizeTag(event.tag) }) },
  getLeagueWar: { ttlMs: TTL.minute, key: (event) => ({ warTag: normalizeTag(event.warTag) }) },
  getCapitalRaidSeasons: { ttlMs: TTL.thirtyMinutes, key: (event) => pick(event, ['tag', 'limit', 'after', 'before'], { tag: normalizeTag(event.tag) }) },
  getLocations: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getLocation: { ttlMs: TTL.day, key: (event) => ({ locationId: event.locationId || '' }) },
  getClanRankings: { ttlMs: TTL.thirtyMinutes, key: (event) => pick(event, ['locationId', 'limit', 'after', 'before']) },
  getPlayerRankings: { ttlMs: TTL.thirtyMinutes, key: (event) => pick(event, ['locationId', 'limit', 'after', 'before']) },
  getBuilderBaseClanRankings: { ttlMs: TTL.thirtyMinutes, key: (event) => pick(event, ['locationId', 'limit', 'after', 'before']) },
  getBuilderBasePlayerRankings: { ttlMs: TTL.thirtyMinutes, key: (event) => pick(event, ['locationId', 'limit', 'after', 'before']) },
  getCapitalRankings: { ttlMs: TTL.thirtyMinutes, key: (event) => pick(event, ['locationId', 'limit', 'after', 'before']) },
  getLeagues: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getLeague: { ttlMs: TTL.day, key: (event) => ({ leagueId: event.leagueId || '' }) },
  getLeagueSeasons: { ttlMs: TTL.day, key: (event) => pick(event, ['leagueId', 'limit', 'after', 'before']) },
  getLeagueSeason: { ttlMs: TTL.sixHours, key: (event) => pick(event, ['leagueId', 'seasonId', 'limit', 'after', 'before']) },
  getWarLeagues: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getWarLeague: { ttlMs: TTL.day, key: (event) => ({ leagueId: event.leagueId || '' }) },
  getCapitalLeagues: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getCapitalLeague: { ttlMs: TTL.day, key: (event) => ({ leagueId: event.leagueId || '' }) },
  getBuilderBaseLeagues: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getBuilderBaseLeague: { ttlMs: TTL.day, key: (event) => ({ leagueId: event.leagueId || '' }) },
  getClanLabels: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getPlayerLabels: { ttlMs: TTL.day, key: (event) => pick(event, ['limit', 'after', 'before']) },
  getGoldPassSeason: { ttlMs: TTL.sixHours, key: () => ({ scope: 'current' }) },
  getIconManifest: { ttlMs: TTL.day, key: () => ({ scope: 'manifest-v2' }) }
};

exports.main = async (event) => {
  const { action } = event || {};

  try {
    switch (action) {
      case 'getPlayer':
        return await requestWithCache(action, event, async () => {
          const { tag } = event;
          if (!tag) return { ok: false, message: '缺少玩家标签' };
          return await clashRequest(`/players/${encodeTag(tag)}`);
        });

      case 'getPlayerBattleLog':
        return await requestWithCache(action, event, async () => {
          const targetTag = event.tag || event.playerTag;
          if (!targetTag) return { ok: false, message: '缺少玩家标签' };
          return await clashRequest(`/players/${encodeTag(targetTag)}/battlelog`);
        });

      case 'getPlayerLeagueHistory':
        return await requestWithCache(action, event, async () => {
          const targetTag = event.tag || event.playerTag;
          if (!targetTag) return { ok: false, message: '缺少玩家标签' };
          return await clashRequest(`/players/${encodeTag(targetTag)}/leaguehistory`);
        });

      case 'verifyToken': {
        const targetTag = event.tag || event.playerTag;
        if (!targetTag) return { ok: false, message: '缺少玩家标签' };
        if (!event.token) return { ok: false, message: '缺少 Token' };
        return await clashRequest(`/players/${encodeTag(targetTag)}/verifytoken`, {
          method: 'POST',
          body: { token: event.token }
        });
      }

      case 'getClan':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return await clashRequest(`/clans/${encodeTag(event.tag)}`);
        });

      case 'getMembers':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          const path = buildPath(`/clans/${encodeTag(event.tag)}/members`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          });
          return await clashRequest(path);
        });

      case 'searchClans':
        return await requestWithCache(action, event, async () => {
          const path = buildPath('/clans', {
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
            before: event.before
          });
          return await clashRequest(path);
        });

      case 'getWarLog':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          const path = buildPath(`/clans/${encodeTag(event.tag)}/warlog`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          });
          return await clashRequest(path);
        });

      case 'getCurrentWar':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return await clashRequest(`/clans/${encodeTag(event.tag)}/currentwar`);
        });

      case 'getLeagueGroup':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          return await clashRequest(`/clans/${encodeTag(event.tag)}/currentwar/leaguegroup`);
        });

      case 'getLeagueWar':
        return await requestWithCache(action, event, async () => {
          if (!event.warTag) return { ok: false, message: '缺少 warTag' };
          return await clashRequest(`/clanwarleagues/wars/${encodeTag(event.warTag)}`);
        });

      case 'getCapitalRaidSeasons':
        return await requestWithCache(action, event, async () => {
          if (!event.tag) return { ok: false, message: '缺少部落标签' };
          const path = buildPath(`/clans/${encodeTag(event.tag)}/capitalraidseasons`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          });
          return await clashRequest(path);
        });

      case 'getLocations':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/locations', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getLocation':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return await clashRequest(`/locations/${event.locationId}`);
        });

      case 'getClanRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return await clashRequest(buildPath(`/locations/${event.locationId}/rankings/clans`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getPlayerRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return await clashRequest(buildPath(`/locations/${event.locationId}/rankings/players`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getBuilderBaseClanRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return await clashRequest(buildPath(`/locations/${event.locationId}/rankings/clans-builder-base`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getBuilderBasePlayerRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return await clashRequest(buildPath(`/locations/${event.locationId}/rankings/players-builder-base`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getCapitalRankings':
        return await requestWithCache(action, event, async () => {
          if (!event.locationId) return { ok: false, message: '缺少 locationId' };
          return await clashRequest(buildPath(`/locations/${event.locationId}/rankings/capitals`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getLeagues':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/leagues', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return await clashRequest(`/leagues/${event.leagueId}`);
        });

      case 'getLeagueSeasons':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return await clashRequest(buildPath(`/leagues/${event.leagueId}/seasons`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getLeagueSeason':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          if (!event.seasonId) return { ok: false, message: '缺少 seasonId' };
          return await clashRequest(buildPath(`/leagues/${event.leagueId}/seasons/${event.seasonId}`, {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getWarLeagues':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/warleagues', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getWarLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return await clashRequest(`/warleagues/${event.leagueId}`);
        });

      case 'getCapitalLeagues':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/capitalleagues', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getCapitalLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return await clashRequest(`/capitalleagues/${event.leagueId}`);
        });

      case 'getBuilderBaseLeagues':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/builderbaseleagues', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getBuilderBaseLeague':
        return await requestWithCache(action, event, async () => {
          if (!event.leagueId) return { ok: false, message: '缺少 leagueId' };
          return await clashRequest(`/builderbaseleagues/${event.leagueId}`);
        });

      case 'getClanLabels':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/labels/clans', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getPlayerLabels':
        return await requestWithCache(action, event, async () => {
          return await clashRequest(buildPath('/labels/players', {
            limit: event.limit,
            after: event.after,
            before: event.before
          }));
        });

      case 'getGoldPassSeason':
        return await requestWithCache(action, event, async () => {
          return await clashRequest('/goldpass/seasons/current');
        });

      case 'getIconManifest':
        return await requestWithCache(action, event, getIconManifest, { allowStaleOnError: true });

      case 'health':
        return {
          ok: true,
          service: 'cocApiService',
          cacheCollection: CACHE_COLLECTION,
          cacheableActions: Object.keys(CACHE_SPECS),
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length,
          actions: ACTIONS
        };

      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cocApiService error:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

async function requestWithCache(action, event, fetcher, options = {}) {
  const spec = CACHE_SPECS[action];
  if (!spec) {
    return await fetcher();
  }

  const keyPayload = spec.key(event || {});
  const cacheKey = `${action}:${stableStringify(keyPayload)}`;
  const forceRefresh = !!(event && (event.forceRefresh || event.noCache));
  const now = Date.now();
  const cached = await readCache(cacheKey);

  if (cached && !forceRefresh && cached.expiresAtMs > now) {
    return withDebugCacheMeta(cached.payload, event, {
      hit: true,
      stale: false,
      cacheKey,
      fetchedAtMs: cached.fetchedAtMs,
      expiresAtMs: cached.expiresAtMs
    });
  }

  const fresh = await fetcher();
  if (fresh && fresh.ok) {
    await writeCache(cacheKey, action, fresh, spec.ttlMs);
    return withDebugCacheMeta(fresh, event, {
      hit: false,
      stale: false,
      cacheKey,
      fetchedAtMs: now,
      expiresAtMs: now + spec.ttlMs
    });
  }

  if (cached && options.allowStaleOnError !== false) {
    console.warn(`[cache-fallback] action=${action} key=${cacheKey}`);
    return withDebugCacheMeta(cached.payload, event, {
      hit: true,
      stale: true,
      cacheKey,
      fetchedAtMs: cached.fetchedAtMs,
      expiresAtMs: cached.expiresAtMs
    });
  }

  return fresh;
}

function withDebugCacheMeta(payload, event, meta) {
  if (!event || !event.debugCache || !payload || typeof payload !== 'object') {
    return payload;
  }
  return {
    ...payload,
    _cache: meta
  };
}

async function readCache(cacheKey) {
  try {
    const docId = makeCacheDocId(cacheKey);
    const res = await db.collection(CACHE_COLLECTION).doc(docId).get();
    if (!res || !res.data || !res.data.payload) return null;
    return res.data;
  } catch (err) {
    return null;
  }
}

async function writeCache(cacheKey, action, payload, ttlMs) {
  try {
    const now = Date.now();
    const docId = makeCacheDocId(cacheKey);
    await db.collection(CACHE_COLLECTION).doc(docId).set({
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
    console.warn(`[cache-write-failed] action=${action} key=${cacheKey}`, err.message);
  }
}

function makeCacheDocId(cacheKey) {
  return crypto.createHash('sha1').update(cacheKey).digest('hex');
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
      return;
    }
    if (source && source[field] !== undefined) {
      result[field] = source[field];
    }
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

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (err) {
          reject(new Error('图标配置解析失败'));
        }
      });
    }).on('error', reject);
  });
}

async function getIconManifest() {
  try {
    const manifest = await httpGetJson(ICON_MANIFEST_URL);
    return { ok: true, data: manifest };
  } catch (err) {
    console.warn('getIconManifest failed:', err.message);
    return { ok: false, message: err.message || '读取图标配置失败' };
  }
}
