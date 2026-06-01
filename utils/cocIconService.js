/**
 * COC 图标服务
 * 统一管理单位图标，支持远程 manifest 和本地 fallback
 */

const fallbackManifest = require('./cocIconManifestFallback');

let manifest = null;
let initialized = false;

/**
 * 初始化图标 manifest
 * 优先从云端获取，失败时使用本地 fallback
 */
function initIconManifest() {
  if (initialized) return Promise.resolve(manifest);

  return new Promise((resolve) => {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getIconManifest' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          manifest = res.result.data;
          initialized = true;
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
    pets: 'pets'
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

module.exports = {
  initIconManifest,
  getUnitIcon,
  getHeroIcon,
  getTroopIcon,
  getSpellIcon,
  getEquipmentIcon,
  getSiegeIcon,
  getPetIcon,
  getIconByType
};
