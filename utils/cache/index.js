/**
 * 统一缓存管理 — 总入口
 */

var core = require('./core');
var keys = require('./keys');
var policies = require('./policies');
var dirty = require('./dirty');
var requestCache = require('./requestCache');

module.exports = {
  core: core,
  keys: keys,
  policies: policies,
  dirty: dirty,
  requestCache: requestCache,

  // 便捷方法
  cachedCall: requestCache.cachedCall,
  mark: dirty.mark,
  markMany: dirty.markMany,
  peek: dirty.peek,
  consume: dirty.consume,
  clearDirty: dirty.clear,
  clearDirtyMany: dirty.clearMany,

  get: core.get,
  getStale: core.getStale,
  set: core.set,
  remove: core.remove,
  hasFresh: core.hasFresh,
  clearByPrefix: core.clearByPrefix,
  clearAll: core.clearAll
};
