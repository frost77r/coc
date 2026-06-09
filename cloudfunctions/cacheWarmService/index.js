const cloud = require('wx-server-sdk');
const crypto = require('crypto');
const http = require('http');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const CACHE_COL = 'coc_api_cache';
const PLAYER_COL = 'coc_player_bindings';
const CLAN_COL = 'coc_clan_bindings';
const EVENTS_COL = 'cwl_events';

const TTL = {
  minute: 60 * 1000,
  fiveMinutes: 5 * 60 * 1000,
  tenMinutes: 10 * 60 * 1000,
  sixHours: 6 * 60 * 60 * 1000
};

exports.main = async (event) => {
  const action = event && event.action ? event.action : 'warmHotData';

  try {
    switch (action) {
      case 'warmHotData':
        return await warmHotData(event || {});
      case 'health':
        return {
          ok: true,
          service: 'cacheWarmService',
          cacheCollection: CACHE_COL,
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length
        };
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cacheWarmService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

async function warmHotData(event) {
  const startedAt = Date.now();
  const playerLimit = clampInt(event.playerLimit, 20, 0, 100);
  const clanLimit = clampInt(event.clanLimit, 20, 0, 100);
  const eventClanLimit = clampInt(event.eventClanLimit, 20, 0, 100);
  const concurrency = clampInt(event.concurrency, 4, 1, 10);
  const includeLeagueHistory = event.includeLeagueHistory !== false;
  const includeClanStatus = event.includeClanStatus !== false;

  const playerTags = uniqueTags([
    ...(await loadHotPlayerTags(playerLimit)),
    ...normalizeTagList(event.playerTags)
  ]);

  const clanTags = uniqueTags([
    ...(await loadHotClanTags(clanLimit)),
    ...(await loadOpenEventClanTags(eventClanLimit)),
    ...normalizeTagList(event.clanTags)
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
    playerSummary: summarizeResults(playerResults),
    clanSummary: summarizeResults(clanResults)
  };
}

async function loadHotPlayerTags(limit) {
  if (limit <= 0) return [];
  try {
    const res = await db.collection(PLAYER_COL)
      .orderBy('updatedAt', 'desc')
      .limit(limit)
      .get();
    return (res.data || []).map((item) => item.playerTag).filter(Boolean);
  } catch (err) {
    console.warn('loadHotPlayerTags failed:', err.message);
    return [];
  }
}

async function loadHotClanTags(limit) {
  if (limit <= 0) return [];
  try {
    const res = await db.collection(CLAN_COL)
      .orderBy('updatedAt', 'desc')
      .limit(limit)
      .get();
    return (res.data || []).map((item) => item.clanTag).filter(Boolean);
  } catch (err) {
    console.warn('loadHotClanTags failed:', err.message);
    return [];
  }
}

async function loadOpenEventClanTags(limit) {
  if (limit <= 0) return [];
  try {
    const res = await db.collection(EVENTS_COL)
      .where({ status: 'open' })
      .limit(Math.max(limit, 50))
      .get();
    const allTags = [];
    (res.data || []).forEach((item) => {
      if (item.type === 'monthly_cwl' && Array.isArray(item.clanTags)) {
        allTags.push(...item.clanTags);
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
  const docId = makeCacheDocId(cacheKey);
  await db.collection(CACHE_COL).doc(docId).set({
    data: {
      cacheKey,
      action,
      payload,
      fetchedAtMs: now,
      expiresAtMs: now + ttlMs,
      updatedAt: db.serverDate()
    }
  });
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
  if (!Array.isArray(list)) return [];
  return list.map(normalizeTag).filter(Boolean);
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

function encodeTag(tag) {
  return encodeURIComponent(normalizeTag(tag));
}

function clashRequest(path, options = {}) {
  const proxyBase = (process.env.COC_PROXY_BASE_URL || '').trim().replace(/\/+$/, '');
  if (proxyBase) {
    return proxyRequest(proxyBase, path, options);
  }
  return directClashRequest(path, options);
}

function proxyRequest(proxyBase, path, options = {}) {
  return new Promise((resolve) => {
    let proxyUrl;
    try {
      proxyUrl = new URL(`${proxyBase}${path}`);
    } catch (err) {
      resolve({ ok: false, message: 'COC_PROXY_BASE_URL 配置错误' });
      return;
    }

    const client = proxyUrl.protocol === 'https:' ? https : http;
    const method = options.method || 'GET';
    const bodyStr = options.body ? JSON.stringify(options.body) : '';

    const req = client.request({
      hostname: proxyUrl.hostname,
      port: proxyUrl.port || (proxyUrl.protocol === 'https:' ? 443 : 80),
      path: proxyUrl.pathname + proxyUrl.search,
      method,
      headers: bodyStr
        ? {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyStr)
          }
        : { Accept: 'application/json' },
      timeout: 15000
    }, (res) => {
      let rawData = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        const status = res.statusCode;
        const body = safeJsonParse(rawData);

        if (!body) {
          resolve({ ok: false, status, message: '代理返回数据解析失败' });
          return;
        }
        if (typeof body.ok === 'boolean') {
          resolve(body);
          return;
        }
        if (status >= 200 && status < 300) {
          resolve({ ok: true, data: body });
          return;
        }
        resolve({
          ok: false,
          status,
          reason: body.reason || '',
          message: body.message || `代理请求失败 (${status})`
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, message: '代理请求超时，请稍后重试' });
    });

    req.on('error', (err) => {
      console.error('proxyRequest failed:', err);
      resolve({ ok: false, message: '代理请求失败，请稍后重试' });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }
    req.end();
  });
}

function directClashRequest(path, options = {}) {
  return new Promise((resolve) => {
    const apiKey = (process.env.COC_API_KEY || '').trim();
    if (!apiKey) {
      resolve({ ok: false, message: '后端未配置 COC_API_KEY 或 COC_PROXY_BASE_URL' });
      return;
    }

    const url = new URL(`https://api.clashofclans.com/v1${path}`);
    const method = options.method || 'GET';
    const bodyStr = options.body ? JSON.stringify(options.body) : '';

    const req = https.request({
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method,
      headers: bodyStr
        ? {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyStr)
          }
        : {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json'
          },
      timeout: 15000
    }, (res) => {
      let rawData = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        const status = res.statusCode;
        if (status >= 200 && status < 300) {
          const data = safeJsonParse(rawData);
          if (data) {
            resolve({ ok: true, data });
          } else {
            resolve({ ok: false, status, message: 'API 返回数据解析失败' });
          }
          return;
        }
        const body = safeJsonParse(rawData) || {};
        resolve({
          ok: false,
          status,
          reason: body.reason || '',
          message: body.message || `Clash API 请求失败 (${status})`
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, message: 'Clash API 请求超时，请稍后重试' });
    });

    req.on('error', (err) => {
      console.error('directClashRequest failed:', err);
      resolve({ ok: false, message: 'Clash API 请求失败，请稍后重试' });
    });

    if (bodyStr) {
      req.write(bodyStr);
    }
    req.end();
  });
}

function safeJsonParse(raw) {
  try {
    return JSON.parse(raw);
  } catch (err) {
    return null;
  }
}
