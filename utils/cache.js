/**
 * 统一本地缓存工具
 * 避免每次切换 tab/page 都重新请求云函数
 */

// 默认缓存有效期 30 分钟
const DEFAULT_CACHE_TTL = 30 * 60 * 1000;

// COC 业务缓存 key 前缀
const CACHE_PREFIX = 'coc_cache_';

/**
 * 获取缓存
 * @param {string} key - 缓存 key
 * @returns {{ hit: boolean, expired: boolean, data: any, savedAt: number, ageMs: number }}
 */
function getCache(key) {
  try {
    const item = wx.getStorageSync(key);
    if (!item || typeof item !== 'object' || !item.savedAt) {
      return { hit: false, expired: false, data: null, savedAt: 0, ageMs: 0 };
    }
    const ageMs = Date.now() - item.savedAt;
    const expired = ageMs > (item.ttl || DEFAULT_CACHE_TTL);
    return {
      hit: true,
      expired,
      data: item.data,
      savedAt: item.savedAt,
      ageMs
    };
  } catch (e) {
    return { hit: false, expired: false, data: null, savedAt: 0, ageMs: 0 };
  }
}

/**
 * 写入缓存
 * @param {string} key - 缓存 key
 * @param {any} data - 缓存数据
 * @param {number} ttl - 缓存有效期（毫秒），默认 30 分钟
 */
function setCache(key, data, ttl = DEFAULT_CACHE_TTL) {
  try {
    wx.setStorageSync(key, {
      data,
      savedAt: Date.now(),
      ttl
    });
  } catch (e) {
    // 写入失败静默处理
  }
}

/**
 * 删除缓存
 * @param {string} key - 缓存 key
 */
function removeCache(key) {
  try {
    wx.removeStorageSync(key);
  } catch (e) {
    // 删除失败静默处理
  }
}

/**
 * 清理所有 COC 业务缓存
 */
function clearCocCache() {
  try {
    const res = wx.getStorageInfoSync();
    const keys = res.keys || [];
    keys.forEach(key => {
      if (key.startsWith(CACHE_PREFIX)) {
        wx.removeStorageSync(key);
      }
    });
  } catch (e) {
    // 清理失败静默处理
  }
}

/**
 * 判断缓存是否过期
 * @param {{ savedAt: number, ttl: number }} cacheItem
 * @returns {boolean}
 */
function isExpired(cacheItem) {
  if (!cacheItem || !cacheItem.savedAt) return true;
  return Date.now() - cacheItem.savedAt > (cacheItem.ttl || DEFAULT_CACHE_TTL);
}

/**
 * 格式化缓存时间
 * @param {number} savedAt - 时间戳
 * @returns {string} 中文时间
 */
function formatCacheTime(savedAt) {
  if (!savedAt) return '';
  const d = new Date(savedAt);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const h = d.getHours().toString().padStart(2, '0');
  const min = d.getMinutes().toString().padStart(2, '0');
  const s = d.getSeconds().toString().padStart(2, '0');
  return `${y}/${m}/${day} ${h}:${min}:${s}`;
}

/**
 * 格式化缓存年龄
 * @param {number} ageMs - 毫秒
 * @returns {string} 中文描述
 */
function formatAge(ageMs) {
  if (ageMs < 60000) return '刚刚';
  if (ageMs < 3600000) return Math.floor(ageMs / 60000) + '分钟前';
  if (ageMs < 86400000) return Math.floor(ageMs / 3600000) + '小时前';
  return Math.floor(ageMs / 86400000) + '天前';
}

/**
 * 标准化标签用于 key（去 #，转大写，只保留字母数字）
 * @param {string} tag
 * @returns {string}
 */
function normalizeTagForKey(tag) {
  if (!tag) return 'default';
  return tag.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

// 缓存 key 生成函数
function makePlayerFullKey(playerTag) {
  return `${CACHE_PREFIX}player_full_${normalizeTagForKey(playerTag)}`;
}

function makeClanFullKey(clanTag) {
  return `${CACHE_PREFIX}clan_full_${normalizeTagForKey(clanTag)}`;
}

function makeClanMembersKey(clanTag) {
  return `${CACHE_PREFIX}clan_members_${normalizeTagForKey(clanTag)}`;
}

function makeCapitalRaidKey(clanTag) {
  return `${CACHE_PREFIX}capital_raid_${normalizeTagForKey(clanTag)}`;
}

function makeCurrentWarKey(clanTag) {
  return `${CACHE_PREFIX}current_war_${normalizeTagForKey(clanTag)}`;
}

function makeWarLogKey(clanTag) {
  return `${CACHE_PREFIX}war_log_${normalizeTagForKey(clanTag)}`;
}

function makeLeagueGroupKey(clanTag) {
  return `${CACHE_PREFIX}league_group_${normalizeTagForKey(clanTag)}`;
}

function makeLeagueWarKey(warTag) {
  return `${CACHE_PREFIX}league_war_${normalizeTagForKey(warTag)}`;
}

function makeWarStatusKey(clanTag) {
  return `${CACHE_PREFIX}war_status_${normalizeTagForKey(clanTag)}`;
}

function makeUserProfileKey() {
  return `${CACHE_PREFIX}user_profile`;
}

module.exports = {
  DEFAULT_CACHE_TTL,
  getCache,
  setCache,
  removeCache,
  clearCocCache,
  isExpired,
  formatCacheTime,
  formatAge,
  makePlayerFullKey,
  makeClanFullKey,
  makeClanMembersKey,
  makeCapitalRaidKey,
  makeCurrentWarKey,
  makeWarLogKey,
  makeLeagueGroupKey,
  makeLeagueWarKey,
  makeWarStatusKey,
  makeUserProfileKey
};
