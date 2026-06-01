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
    // 尝试从云端获取 manifest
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
 * 获取单位图标 URL
 * @param {string} type - 类型：heroes/troops/spells/equipment/sieges/pets
 * @param {string} name - 单位英文名
 * @returns {string} 图标 URL
 */
function getUnitIcon(type, name) {
  if (!manifest) {
    manifest = fallbackManifest;
  }

  const typeMap = manifest[type] || {};
  const relativePath = typeMap[name];

  if (!relativePath) {
    return '/images/coc/default-unit.png';
  }

  // 如果是完整 URL，直接返回
  if (relativePath.startsWith('http')) {
    return relativePath;
  }

  // 拼接 baseUrl
  const baseUrl = manifest.baseUrl || '';
  return baseUrl ? baseUrl + '/' + relativePath : relativePath;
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
 * 根据类型获取图标
 */
function getIconByType(type, name) {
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
  return getUnitIcon(typeMap[type] || type, name);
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
