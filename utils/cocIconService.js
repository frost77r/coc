/**
 * COC 图标服务
 * 统一管理单位图标，支持远程 manifest 和本地 fallback
 * 支持 wx storage 缓存 + 版本号校验 + 后台自动刷新 + 事件通知
 */

const { callApi } = require('./api');
const fallbackManifest = require('./cocIconManifestFallback');
const iconCacheService = require('./iconCacheService');

const MANIFEST_CACHE_KEY = 'coc_icon_manifest_cache';
const MANIFEST_VERSION_KEY = 'coc_icon_manifest_version';
const BG_REFRESH_COOLDOWN_MS = 10 * 60 * 1000;

let manifest = null;
let initialized = false;
let manifestSource = ''; // 'remote' | 'storage' | 'fallback'
let lastBgRefreshAt = 0;
let bgRefreshPromise = null;
let initPromise = null;

// ========== 事件机制 ==========
const listeners = [];

function onManifestUpdated(fn) {
  if (typeof fn !== 'function') return function noop() {};
  listeners.push(fn);
  return function off() {
    const idx = listeners.indexOf(fn);
    if (idx >= 0) listeners.splice(idx, 1);
  };
}

function notifyManifestUpdated(oldVersion, newVersion) {
  listeners.slice().forEach(fn => {
    try { fn({ oldVersion, newVersion, manifest }); } catch (e) {}
  });
}

// ========== 核心函数 ==========

function fetchRemoteManifest(options = {}) {
  return callApi('cocApiService', {
    action: 'getIconManifest',
    forceRefresh: !!options.forceRefresh,
    noCache: !!options.forceRefresh,
    debugCache: !!options.debugCache
  }).then(res => {
    const result = res.result || {};
    if (result.ok && result.data) return result.data;
    throw new Error(result.message || '读取图标配置失败');
  });
}

function applyRemoteManifest(remoteManifest) {
  const oldVersion = (manifest && manifest.version) || '';
  const newVersion = remoteManifest.version || '';

  manifest = remoteManifest;
  initialized = true;
  manifestSource = 'remote';

  try {
    wx.setStorageSync(MANIFEST_CACHE_KEY, remoteManifest);
    wx.setStorageSync(MANIFEST_VERSION_KEY, newVersion);
  } catch (e) {}

  iconCacheService.syncIconCacheVersion(newVersion);

  if (newVersion && newVersion !== oldVersion) {
    console.info('[icon manifest] updated:', oldVersion, '->', newVersion);
    notifyManifestUpdated(oldVersion, newVersion);
  }
}

async function refreshManifestInBackground() {
  const now = Date.now();
  if (bgRefreshPromise) return bgRefreshPromise;
  if (lastBgRefreshAt && (now - lastBgRefreshAt) < BG_REFRESH_COOLDOWN_MS) return;
  lastBgRefreshAt = now;
  bgRefreshPromise = (async () => {
    try {
      const remoteManifest = await fetchRemoteManifest();
      const remoteVersion = remoteManifest.version || '';
      const currentVersion = (manifest && manifest.version) || '';

      if (remoteVersion && remoteVersion !== currentVersion) {
        applyRemoteManifest(remoteManifest);
      }
    } catch (err) {
      lastBgRefreshAt = 0;
      console.warn('[icon manifest] background refresh failed:', err);
    } finally {
      bgRefreshPromise = null;
    }
  })();
  return bgRefreshPromise;
}

function useFallback() {
  manifest = fallbackManifest;
  initialized = true;
  manifestSource = 'fallback';
  // fallback 不写入 storage，避免污染后续云端拉取
}

/**
 * 初始化图标 manifest
 * @param {Object} options
 * @param {boolean} options.forceRefresh - 强制从云端拉取
 * @param {boolean} options.backgroundRefresh - 后台检查云端更新（默认 true）
 */
function initIconManifest(options = {}) {
  const forceRefresh = !!options.forceRefresh;
  const backgroundRefresh = options.backgroundRefresh !== false;

  // forceRefresh：清空一切，直接走云端
  if (forceRefresh) {
    manifest = null;
    initialized = false;
    manifestSource = '';
    lastBgRefreshAt = 0;
    initPromise = null;
    try {
      wx.removeStorageSync(MANIFEST_CACHE_KEY);
      wx.removeStorageSync(MANIFEST_VERSION_KEY);
    } catch (e) {}

    return fetchRemoteManifest({
      forceRefresh: true,
      debugCache: true
    }).then(remoteManifest => {
      lastBgRefreshAt = Date.now();
      applyRemoteManifest(remoteManifest);
      return manifest;
    }).catch(() => {
      useFallback();
      return manifest;
    });
  }

  // 如果当前用的是 fallback，必须重新尝试拉云端（复用并发中的请求）
  if (initialized && manifestSource === 'fallback') {
    if (bgRefreshPromise) return bgRefreshPromise.then(() => manifest);
    bgRefreshPromise = fetchRemoteManifest().then(remoteManifest => {
      lastBgRefreshAt = Date.now();
      applyRemoteManifest(remoteManifest);
      return manifest;
    }).catch(() => manifest).finally(() => { bgRefreshPromise = null; });
    return bgRefreshPromise;
  }

  // 已初始化且非 fallback：先用缓存，按 10 分钟冷却期后台检查更新
  if (initialized) {
    if (backgroundRefresh) {
      refreshManifestInBackground();
    }
    return Promise.resolve(manifest);
  }

  if (initPromise) return initPromise;

  // 首次初始化
  initPromise = new Promise((resolve) => {
    // 1. 尝试从 wx storage 读取缓存
    try {
      const cachedVersion = wx.getStorageSync(MANIFEST_VERSION_KEY);
      const cachedManifest = wx.getStorageSync(MANIFEST_CACHE_KEY);
      if (cachedManifest && cachedVersion === cachedManifest.version) {
        manifest = cachedManifest;
        initialized = true;
        manifestSource = 'storage';
        iconCacheService.syncIconCacheVersion(manifest.version);
        resolve(manifest);

        if (backgroundRefresh) {
          refreshManifestInBackground();
        }
        return;
      }
    } catch (e) {}

    // 2. 无缓存，从云端获取
    fetchRemoteManifest().then(remoteManifest => {
      lastBgRefreshAt = Date.now();
      applyRemoteManifest(remoteManifest);
      resolve(manifest);
    }).catch(() => {
      useFallback();
      resolve(manifest);
    });
  }).finally(() => { initPromise = null; });
  return initPromise;
}

function clearManifestCache(options = {}) {
  manifest = null;
  initialized = false;
  manifestSource = '';
  lastBgRefreshAt = 0;
  initPromise = null;
  try {
    wx.removeStorageSync(MANIFEST_CACHE_KEY);
    wx.removeStorageSync(MANIFEST_VERSION_KEY);
  } catch (e) {}

  if (options.clearIcons) {
    iconCacheService.clearIconCache();
  }
}

async function forceRefreshManifest() {
  clearManifestCache({ clearIcons: true });
  return await initIconManifest({ forceRefresh: true });
}

function getManifestVersion() {
  return (manifest && manifest.version) || '';
}

function getManifestDebugInfo() {
  return {
    initialized,
    source: manifestSource,
    version: (manifest && manifest.version) || '',
    baseUrl: (manifest && manifest.baseUrl) || '',
    types: manifest ? Object.keys(manifest).filter(k => typeof manifest[k] === 'object') : []
  };
}

// ========== URL / 类型 ==========

function joinUrl(baseUrl, path) {
  if (!baseUrl || !path) return '';
  return baseUrl.replace(/\/$/, '') + '/' + path.replace(/^\//, '');
}

function normalizeType(type) {
  const typeMap = {
    hero: 'heroes', heroes: 'heroes',
    troop: 'troops', troops: 'troops',
    spell: 'spells', spells: 'spells',
    equipment: 'equipment',
    siege: 'sieges', sieges: 'sieges',
    pet: 'pets', pets: 'pets',
    squad: 'squads', squads: 'squads',
    guardian: 'guardians', guardians: 'guardians',
    townhall: 'townhalls', townhalls: 'townhalls', th: 'townhalls',
    building: 'building', buildings: 'building',
    icon: 'icons', icons: 'icons'
  };
  return typeMap[type] || type;
}

function getFallbackIcon(type) {
  const m = manifest || fallbackManifest;
  const fallback = m.fallback || {};
  const normalizedType = normalizeType(type);
  if (normalizedType === 'heroes') {
    return joinUrl(m.baseUrl || '', fallback.hero || fallback.unit || '');
  }
  return joinUrl(m.baseUrl || '', fallback.unit || '');
}

function getUnitIcon(type, name) {
  if (!manifest) {
    manifest = fallbackManifest;
    manifestSource = manifestSource || 'fallback';
  }

  const normalizedType = normalizeType(type);
  let path = manifest[normalizedType] && manifest[normalizedType][name];
  let baseUrl = manifest.baseUrl || '';

  // 若本地缓存的旧 manifest 尚未刷新到新版导致新分类/新单位缺失，兜底回落内置最新清单
  if (!path && fallbackManifest[normalizedType] && fallbackManifest[normalizedType][name]) {
    path = fallbackManifest[normalizedType][name];
    baseUrl = fallbackManifest.baseUrl || baseUrl;
  }

  if (!path) {
    if (normalizedType === 'troops' || normalizedType === 'sieges') return manifest.fallback?.unit || '';
    if (normalizedType === 'heroes') return manifest.fallback?.hero || '';
    if (normalizedType === 'equipment') return manifest.fallback?.equipment || '';
    return '';
  }

  if (/^https?:\/\//.test(path) || /^cloud:\/\//.test(path)) return path;
  return joinUrl(baseUrl, path);
}

function getIconByType(type, name) {
  return getUnitIcon(type, name);
}

function getHeroIcon(name) { return getUnitIcon('heroes', name); }
function getTroopIcon(name) { return getUnitIcon('troops', name); }
function getSpellIcon(name) { return getUnitIcon('spells', name); }
function getEquipmentIcon(name) { return getUnitIcon('equipment', name); }
function getSiegeIcon(name) { return getUnitIcon('sieges', name); }
function getPetIcon(name) { return getUnitIcon('pets', name); }
function getSquadIcon(name) { return getUnitIcon('squads', name); }
function getGuardianIcon(name) { return getUnitIcon('guardians', name); }
function getStaticIcon(name) { return getUnitIcon('icons', name); }

function getTownHallIcon(level) {
  const key = String(level || '').trim();
  if (!key) return '';
  return getUnitIcon('townhalls', key);
}

function getBuilderBaseLevelIcon(id, level) {
  if (!manifest) {
    manifest = fallbackManifest;
    manifestSource = manifestSource || 'fallback';
  }
  const key = String(id == null ? '' : id);
  const remoteMap = manifest.builderBaseLevels && manifest.builderBaseLevels[key];
  const fallbackMap = fallbackManifest.builderBaseLevels && fallbackManifest.builderBaseLevels[key];
  const mapForId = remoteMap || fallbackMap;
  if (!mapForId) return getUnitIcon('village', "Builder's Hut");
  const levels = Object.keys(mapForId).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!levels.length) return getUnitIcon('village', "Builder's Hut");
  const requested = Number(level);
  const exact = Number.isFinite(requested) && mapForId[String(requested)];
  const usable = exact || mapForId[String(levels[levels.length - 1])];
  const baseUrl = remoteMap
    ? manifest.baseUrl || fallbackManifest.baseUrl || ''
    : fallbackManifest.baseUrl || manifest.baseUrl || '';
  return joinUrl(baseUrl, usable);
}

// 预留：按等级获取建筑/陷阱外观图标（服务端 manifest 补齐 buildingLevels 后自动生效，未命中回退默认单图）
function getBuildingLevelIcon(name, level) {
  if (!name) return '';
  if (!manifest) {
    manifest = fallbackManifest;
    manifestSource = manifestSource || 'fallback';
  }
  const lvKey = level != null ? String(level) : '';
  let levelMap = manifest.buildingLevels && manifest.buildingLevels[name];
  let path = levelMap && lvKey ? levelMap[lvKey] : '';
  let baseUrl = manifest.baseUrl || '';
  if (!path && fallbackManifest.buildingLevels && fallbackManifest.buildingLevels[name] && lvKey) {
    path = fallbackManifest.buildingLevels[name][lvKey] || '';
    baseUrl = fallbackManifest.baseUrl || baseUrl;
  }
  if (path) {
    // 兼容线上旧版 v8 manifest 中带撇号/点号建筑的文件名偏差（无需重部署后端即可立即可用）
    path = path
      .replace(/^village-levels\/builders-hut-/, 'village-levels/builder-s-hut-')
      .replace(/^village-levels\/bobs-hut-/, 'village-levels/b-o-b-s-hut-');
    if (/^https?:\/\//.test(path) || /^cloud:\/\//.test(path)) return path;
    return joinUrl(baseUrl, path);
  }
  return getUnitIcon('village', name);
}

function getLeagueTierIconKey(input) {
  const tier = input && input.leagueTier ? input.leagueTier : input || {};
  const id = Number(tier.id || tier.leagueTierId || (input && input.leagueTierId) || 0);
  const name = String(tier.name || tier.leagueTierName || (input && input.leagueTierName) || '');

  if (Number.isFinite(id) && id >= 105000034 && id <= 105000036) {
    const subTier = (id - 105000000) % 3;
    if (subTier === 1) return 'league_iii';
    if (subTier === 2) return 'league_ii';
    return 'league_i';
  }

  if (/\bIII\b|(^|\D)3($|\D)/.test(name)) return 'league_iii';
  if (/\bII\b|(^|\D)2($|\D)/.test(name)) return 'league_ii';
  return 'league_i';
}

function getLeagueTierIcon(input) {
  if (!input) return '';
  const tier = input && input.leagueTier ? input.leagueTier : input || {};
  const id = Number(tier.id || tier.leagueTierId || (input && input.leagueTierId) || 0);
  const name = String(tier.name || tier.leagueTierName || (input && input.leagueTierName) || '');
  const isLegend = (Number.isFinite(id) && id >= 105000034 && id <= 105000036) || /legend/i.test(name);

  if (isLegend) {
    return getStaticIcon(getLeagueTierIconKey(input));
  }

  const tierUrls = tier.iconUrls || {};
  const leagueUrls = input && input.league && input.league.iconUrls ? input.league.iconUrls : {};
  return tierUrls.small || tierUrls.large || tierUrls.medium || tierUrls.tiny ||
    leagueUrls.small || leagueUrls.medium || leagueUrls.tiny || leagueUrls.large || '';
}

function getWarEntryIcon(status) {
  return getStaticIcon(status === 'cwl' ? 'clan-cwl' : 'clan-war');
}

async function getCachedIconByType(type, name) {
  const remoteUrl = getIconByType(type, name);
  if (!remoteUrl) return '';
  return await iconCacheService.getCachedIconUrl(remoteUrl, {
    version: getManifestVersion()
  });
}

module.exports = {
  initIconManifest,
  clearManifestCache,
  forceRefreshManifest,
  getManifestVersion,
  getManifestDebugInfo,
  onManifestUpdated,
  getUnitIcon,
  getHeroIcon,
  getTroopIcon,
  getSpellIcon,
  getEquipmentIcon,
  getSiegeIcon,
  getPetIcon,
  getSquadIcon,
  getGuardianIcon,
  getStaticIcon,
  getTownHallIcon,
  getBuildingLevelIcon,
  getBuilderBaseLevelIcon,
  getLeagueTierIconKey,
  getLeagueTierIcon,
  getWarEntryIcon,
  getIconByType,
  getCachedIconByType
};
