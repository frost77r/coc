/**
 * 统一基础缓存层
 * 新前缀 coc_cache_v2_ 避免与旧 coc_cache_ 冲突
 */

var CACHE_PREFIX = 'coc_cache_v2_';
var DEFAULT_TTL = 30 * 60 * 1000; // 30 分钟

/**
 * 获取缓存（未命中或过期返回 hit=false）
 * @param {string} key
 * @returns {{ hit: boolean, expired: boolean, data: any, timestamp: number, expireAt: number }}
 */
function get(key) {
  try {
    var fullKey = CACHE_PREFIX + key;
    var item = wx.getStorageSync(fullKey);
    if (!item || typeof item !== 'object' || !item.savedAt) {
      return { hit: false, expired: false, data: null, timestamp: 0, expireAt: 0 };
    }
    var now = Date.now();
    var ttl = item.ttl || DEFAULT_TTL;
    var expired = now - item.savedAt > ttl;
    if (expired) {
      return { hit: false, expired: true, data: item.data, timestamp: item.savedAt, expireAt: item.savedAt + ttl };
    }
    return { hit: true, expired: false, data: item.data, timestamp: item.savedAt, expireAt: item.savedAt + ttl };
  } catch (e) {
    return { hit: false, expired: false, data: null, timestamp: 0, expireAt: 0 };
  }
}

/**
 * 获取缓存（即使过期也返回 hit=true，只要存在）
 * @param {string} key
 * @returns {{ hit: boolean, expired: boolean, data: any, timestamp: number, expireAt: number }}
 */
function getStale(key) {
  try {
    var fullKey = CACHE_PREFIX + key;
    var item = wx.getStorageSync(fullKey);
    if (!item || typeof item !== 'object' || !item.savedAt) {
      return { hit: false, expired: false, data: null, timestamp: 0, expireAt: 0 };
    }
    var now = Date.now();
    var ttl = item.ttl || DEFAULT_TTL;
    var expired = now - item.savedAt > ttl;
    return { hit: true, expired: expired, data: item.data, timestamp: item.savedAt, expireAt: item.savedAt + ttl };
  } catch (e) {
    return { hit: false, expired: false, data: null, timestamp: 0, expireAt: 0 };
  }
}

/**
 * 写入缓存
 * @param {string} key
 * @param {any} data
 * @param {number} [ttl] 毫秒
 */
function set(key, data, ttl) {
  try {
    var fullKey = CACHE_PREFIX + key;
    wx.setStorageSync(fullKey, {
      data: data,
      savedAt: Date.now(),
      ttl: ttl || DEFAULT_TTL
    });
  } catch (e) {
    // 静默
  }
}

/**
 * 删除单个 key
 * @param {string} key
 */
function remove(key) {
  try {
    wx.removeStorageSync(CACHE_PREFIX + key);
  } catch (e) {
    // 静默
  }
}

/**
 * 检查是否有未过期的缓存
 * @param {string} key
 * @returns {boolean}
 */
function hasFresh(key) {
  return get(key).hit;
}

/**
 * 按前缀清除缓存
 * @param {string} prefix - 不含 CACHE_PREFIX 的业务前缀
 */
function clearByPrefix(prefix) {
  try {
    var fullPrefix = CACHE_PREFIX + prefix;
    var res = wx.getStorageInfoSync();
    var keys = res.keys || [];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf(fullPrefix) === 0) {
        wx.removeStorageSync(keys[i]);
      }
    }
  } catch (e) {
    // 静默
  }
}

/**
 * 清除所有 v2 缓存
 */
function clearAll() {
  try {
    var res = wx.getStorageInfoSync();
    var keys = res.keys || [];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf(CACHE_PREFIX) === 0) {
        wx.removeStorageSync(keys[i]);
      }
    }
  } catch (e) {
    // 静默
  }
}

module.exports = {
  CACHE_PREFIX: CACHE_PREFIX,
  DEFAULT_TTL: DEFAULT_TTL,
  get: get,
  getStale: getStale,
  set: set,
  remove: remove,
  hasFresh: hasFresh,
  clearByPrefix: clearByPrefix,
  clearAll: clearAll
};
