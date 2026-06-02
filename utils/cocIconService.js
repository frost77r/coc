/**
 * COC 图标服务
 * 统一管理单位图标，支持远程 manifest 和本地 fallback
 * 支持 wx storage 缓存 + 版本号校验自动刷新
 */

const fallbackManifest = require('./cocIconManifestFallback');
const iconCacheService = require('./iconCacheService');

const MANIFEST_CACHE_KEY = 'coc_icon_manifest_cache';
const MANIFEST_VERSION_KEY = 'coc_icon_manifest_version';

let manifest = null;
let initialized = false;

/**
 * 初始化图标 manifest
 * 优先级：内存 → wx storage（版本校验）→ 云端 → 本地 fallback
 */
function initIconManifest() {
  if (initialized) return Promise.resolve(manifest);

  return new Promise((resolve) => {
    // 1. 尝试从 wx storage 读取缓存
    try {
      const cachedVersion = wx.getStorageSync(MANIFEST_VERSION_KEY);
      const cachedManifest = wx.getStorageSync(MANIFEST_CACHE_KEY);
      if (cachedManifest && cachedVersion === cachedManifest.version) {
        manifest = cachedManifest;
        initialized = true;
        iconCacheService.syncIconCacheVersion(manifest.version);
        resolve(manifest);
        return;
      }
    } catch (e) {
      // storage 读取失败，继续走云端
    }

    // 2. 从云端获取
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getIconManifest' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          manifest = res.result.data;
          initialized = true;
          iconCacheService.syncIconCacheVersion(manifest.version);
          // 写入 wx storage 缓存
          try {
            wx.setStorageSync(MANIFEST_CACHE_KEY, manifest);
            wx.setStorageSync(MANIFEST_VERSION_KEY, manifest.version || '');
          } catch (e) {
            // storage 写入失败不影响使用
          }
          resolve(manifest);
        } else {
          useFallback();
          resolve(manifest);
        }
      },
      fail: () => {
        useFallback();
        resolve(manifest);
      }
    });
  });
}

function useFallback() {
  manifest = fallbackManifest;
  initialized = true;
  iconCacheService.syncIconCacheVersion(manifest.version);
  try {
    wx.setStorageSync(MANIFEST_CACHE_KEY, manifest);
    wx.setStorageSync(MANIFEST_VERSION_KEY, manifest.version || '');
  } catch (e) {}
}

/**
 * 清除图标 manifest 缓存（开发调试用）
 */
function clearManifestCache() {
  manifest = null;
  initialized = false;
  try {
    wx.removeStorageSync(MANIFEST_CACHE_KEY);
    wx.removeStorageSync(MANIFEST_VERSION_KEY);
  } catch (e) {}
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
 * @param {string} type - 类型：heroes/troops/spells/equipment/sieges/pets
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
    return getFallbackIcon(normalizedType) || '';
  }

  return joinUrl(manifest.baseUrl || '', relativePath);
}

/**
 * 根据类型获取图标
 */
function getIconByType(type, name) {
  return getUnitIcon(normalizeType(type), name);
}

/**
 * 获取英雄图标
 */
function getHeroIcon(name) {
  return getUnitIcon('heroes', name);
}

/**
 * 获取兵种图标
 */
function getTroopIcon(name) {
  return getUnitIcon('troops', name);
}

/**
 * 获取法术图标
 */
function getSpellIcon(name) {
  return getUnitIcon('spells', name);
}

/**
 * 获取装备图标
 */
function getEquipmentIcon(name) {
  return getUnitIcon('equipment', name);
}

/**
 * 获取攻城器械图标
 */
function getSiegeIcon(name) {
  return getUnitIcon('sieges', name);
}

/**
 * 获取宠物图标
 */
function getPetIcon(name) {
  return getUnitIcon('pets', name);
}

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
 * @param {string} type
 * @param {string} name
 * @returns {Promise<string>}
 */
async function getCachedIconByType(type, name) {
  const remoteUrl = getIconByType(type, name);
  if (!remoteUrl) return '';
  return await iconCacheService.getCachedIconUrl(remoteUrl);
}

module.exports = {
  initIconManifest,
  clearManifestCache,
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
