/**
 * 统一 dirty 标记管理
 * 底层存到 getApp().globalData.cacheDirtyMap
 */

function getDirtyMap() {
  try {
    var app = getApp();
    if (!app) return {};
    if (!app.globalData) app.globalData = {};
    if (!app.globalData.cacheDirtyMap) app.globalData.cacheDirtyMap = {};
    return app.globalData.cacheDirtyMap;
  } catch (e) {
    return {};
  }
}

/**
 * 标记 key 为 dirty
 * @param {string} key
 */
function mark(key) {
  getDirtyMap()[key] = true;
}

/**
 * 批量标记
 * @param {string[]} keys
 */
function markMany(keys) {
  var map = getDirtyMap();
  for (var i = 0; i < keys.length; i++) {
    map[keys[i]] = true;
  }
}

/**
 * 只读不消费
 * @param {string} key
 * @returns {boolean}
 */
function peek(key) {
  return !!getDirtyMap()[key];
}

/**
 * 读并清除。仅在请求真正发出后调用。
 * @param {string} key
 * @returns {boolean}
 */
function consume(key) {
  var map = getDirtyMap();
  var val = !!map[key];
  map[key] = false;
  return val;
}

/**
 * 清除单个 dirty
 * @param {string} key
 */
function clear(key) {
  getDirtyMap()[key] = false;
}

/**
 * 批量清除
 * @param {string[]} keys
 */
function clearMany(keys) {
  var map = getDirtyMap();
  for (var i = 0; i < keys.length; i++) {
    map[keys[i]] = false;
  }
}

module.exports = {
  mark: mark,
  markMany: markMany,
  peek: peek,
  consume: consume,
  clear: clear,
  clearMany: clearMany
};
