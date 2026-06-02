/**
 * COC 图标服务
 * 统一管理单位图标，支持远程 manifest 和本地 fallback
 * 支持 wx storage 缓存 + 版本号校验 + 后台自动刷新
 */

const fallbackManifest = require('./cocIconManifestFallback');
const iconCacheService = require('./iconCacheService');

const MANIFEST_CACHE_KEY = 'coc_icon_manifest_cache';
const MANIFEST_VERSION_KEY = 'coc_icon_manifest_version';

let manifest = null;
let initialized = false;

/**
 * 从云端拉取 manifest
 */
function fetchRemoteManifest() {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getIconManifest' },
      success(res) {
        const result = res.result || {};
        if (result.ok && result.data) {
          resolve(result.data);
        } else {
          reject(new Error(result.message || '读取图标配置失败'));
        }
      },
      fail: reject
    });
  });
}

/**
 * 后台静默刷新 manifest
 * - 不阻塞当前页面
 * - 仅在云端 version 不同时更新本地缓存
 */
async function refreshManifestInBackground() {
  try {
    const remoteManifest = await fetchRemoteManifest();
    const remoteVersion = remoteManifest.version || '';
    const currentVersion = (manifest && manifest.version) || '';

    if (remoteVersion && remoteVersion !== currentVersion) {
      manifest = remoteManifest;
      initialized = true;

      try {
        wx.setStorageSync(MANIFEST_CACHE_KEY, remoteManifest);
        wx.setStorageSync(MANIFEST_VERSION_KEY, remoteVersion);
      } catch (e) {}

      iconCacheService.syncIconCacheVersion(remoteVersion);

      console.info('[icon manifest] updated:', currentVersion, '->', remoteVersion);

      // 通知 app 全局版本变更
      if (typeof getApp === 'function') {
        const app = getApp();
        app.globalData = app.globalData || {};
        app.globalData.iconManifestVersion = remoteVersion;
      }
    }
  } catch (err) {
    console.warn('[icon manifest] background refresh failed:', err);
  }
}

/**
 * 初始化图标 manifest
 * @param {Object} options
 * @param {boolean} options.forceRefresh - 强制从云端拉取，忽略本地缓存
 * @param {boolean} options.backgroundRefresh - 是否后台检查云端更新（默认 true）
 */
function initIconManifest(options = {}) {
  const forceRefresh = !!options.forceRefresh;
  const backgroundRefresh = options.backgroundRefresh !== false;

  // forceRefresh：清空一切，直接走云端
  if (forceRefresh) {
    manifest = null;
    initialized = false;
    try {
      wx.removeStorageSync(MANIFEST_CACHE_KEY);
      wx.removeStorageSync(MANIFEST_VERSION_KEY);
    } catch (e) {}

    return fetchRemoteManifest().then(remoteManifest => {
      manifest = remoteManifest;
      initialized = true;
      iconCacheService.syncIconCacheVersion(manifest.version);
      try {
        wx.setStorageSync(MANIFEST_CACHE_KEY, manifest);
        wx.setStorageSync(MANIFEST_VERSION_KEY, manifest.version || '');
      } catch (e) {}
      return manifest;
    }).catch(() => {
      useFallback();
      return manifest;
    });
  }

  // 非 forceRefresh：先用缓存快速首屏
  if (initialized) return Promise.resolve(manifest);

  return new Promise((resolve) => {
    // 1. 尝试从 wx storage 读取缓存
    let hasCache = false;
    try {
      const cachedVersion = wx.getStorageSync(MANIFEST_VERSION_KEY);
      const cachedManifest = wx.getStorageSync(MANIFEST_CACHE_KEY);
      if (cachedManifest && cachedVersion === cachedManifest.version) {
        manifest = cachedManifest;
        initialized = true;
        iconCacheService.syncIconCacheVersion(manifest.version);
        resolve(manifest);
        hasCache = true;

        // 后台检查云端是否有新版本
        if (backgroundRefresh) {
          refreshManifestInBackground();
        }
        return;
      }
    } catch (e) {}

    // 2. 无缓存，从云端获取
    fetchRemoteManifest().then(remoteManifest => {
      manifest = remoteManifest;
      initialized = true;
      iconCacheService.syncIconCacheVersion(manifest.version);
      try {
        wx.setStorageSync(MANIFEST_CACHE_KEY, manifest);
        wx.setStorageSync(MANIFEST_VERSION_KEY, manifest.version || '');
      } catch (e) {}
      resolve(manifest);
    }).catch(() => {
      useFallback();
      resolve(manifest);
    });
  });
}

function useFallback() {
  manifest = fallbackManifest;
  initialized = true;
  iconCacheService.syncIconCacheVersion(manifest.version);
  // fallback 不写入 storage，避免污染后续云端拉取
}

/**
 * 清除图标 manifest 缓存
 * @param {Object} options
 * @param {boolean} options.clearIcons - 是否同时清理图片缓存
 */
function clearManifestCache(options = {}) {
  manifest = null;
  initialized = false;
  try {
    wx.removeStorageSync(MANIFEST_CACHE_KEY);
    wx.removeStorageSync(MANIFEST_VERSION_KEY);
  } catch (e) {}

  if (options.clearIcons) {
    iconCacheService.clearIconCache();
  }
}

/**
 * 强制刷新 manifest + 清理图片缓存（开发调试用）
 */
async function forceRefreshManifest() {
  clearManifestCache({ clearIcons: true });
  return await initIconManifest({ forceRefresh: true });
}

/**
 * 获取当前 manifest 版本号
 */
function getManifestVersion() {
  return (manifest && manifest.version) || '';
}

/**
 * 拼接 URL，避免双斜杠
 */
function joinUrl(baseUrl, path) {
  if (!path) return '';
  if (path.indexOf('http') === 0 || path.indexOf('/') === 0) return path;
  if (!baseUrl) return path;
  return baseUrl.replace(/\/$/, '') + '/' + path.replace(/^\//, '');
}

/**
 * 标准化类型名
 */
function normalizeType(type) {
  const typeMap = {
    hero: 'heroes',
    heroes: 'heroes',
    troop: 'troops',
    troops: 'troops',
    spell: 'spells',
    spells: 'spells',
    equipment: 'equipment',
    siege: 'sieges',
    sieges: 'sieges',
    pet: 'pets',
    pets: 'pets',
    townhall: 'townhalls',
    townhalls: 'townhalls',
    th: 'townhalls'
  };
  return typeMap[type] || type;
}

/**
 * 获取 fallback 图标
 */
function getFallbackIcon(type) {
  const m = manifest || fallbackManifest;
  const fallback = m.fallback || {};
  const normalizedType = normalizeType(type);

  if (normalizedType === 'heroes') {
    return joinUrl(m.baseUrl || '', fallback.hero || fallback.unit || '');
  }

  return joinUrl(m.baseUrl || '', fallback.unit || '');
}

/**
 * 获取单位图标 URL
 * @param {string} type - 类型：heroes/troops/spells/equipment/sieges/pets/townhalls
 * @param {string} name - 单位英文名
 * @returns {string} 图标 URL，找不到返回空字符串
 */
function getUnitIcon(type, name) {
  if (!manifest) {
    manifest = fallbackManifest;
  }

  const normalizedType = normalizeType(type);
  const typeMap = manifest[normalizedType] || {};
  const relativePath = typeMap[name];

  if (!relativePath) {
    return '';
  }

  return joinUrl(manifest.baseUrl || '', relativePath);
}

/**
 * 根据类型获取图标
 */
function getIconByType(type, name) {
  return getUnitIcon(normalizeType(type), name);
}

function getHeroIcon(name) { return getUnitIcon('heroes', name); }
function getTroopIcon(name) { return getUnitIcon('troops', name); }
function getSpellIcon(name) { return getUnitIcon('spells', name); }
function getEquipmentIcon(name) { return getUnitIcon('equipment', name); }
function getSiegeIcon(name) { return getUnitIcon('sieges', name); }
function getPetIcon(name) { return getUnitIcon('pets', name); }

/**
 * 获取大本营图标
 * @param {number|string} level - 大本营等级 1-18
 */
function getTownHallIcon(level) {
  const key = String(level || '').trim();
  if (!key) return '';
  return getUnitIcon('townhalls', key);
}

/**
 * 异步获取带本地缓存的图标 URL
 */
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
  getUnitIcon,
  getHeroIcon,
  getTroopIcon,
  getSpellIcon,
  getEquipmentIcon,
  getSiegeIcon,
  getPetIcon,
  getTownHallIcon,
  getIconByType,
  getCachedIconByType
};
