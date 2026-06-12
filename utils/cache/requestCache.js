/**
 * 统一请求缓存
 * 核心模块：缓存优先 + 后台刷新 + 强制刷新 + pending 去重
 */

var core = require('./core');
var dirty = require('./dirty');

// pending 去重：key → Promise
var pendingMap = {};

/**
 * 统一缓存请求
 * @param {Object} options
 * @param {string} options.key - 缓存 key（不含前缀）
 * @param {number} options.ttl - TTL 毫秒
 * @param {Function} options.request - () => Promise 的请求函数
 * @param {boolean} [options.preferCache=true] - 是否优先读缓存
 * @param {boolean} [options.forceRefresh=false] - 是否强制刷新（绕过缓存）
 * @param {boolean} [options.backgroundRefresh=false] - 缓存命中后是否后台刷新
 * @param {boolean} [options.staleOnError=true] - 网络失败时是否返回旧缓存
 * @param {boolean} [options.skipCache=false] - 完全跳过缓存读写
 * @param {string} [options.consumeDirtyKey] - 成功后 consume 的 dirty key
 * @param {Function} [options.transform] - 数据变换函数
 * @param {Function} [options.onCache] - 缓存命中回调（先展示缓存时调用）
 * @param {Function} [options.onFresh] - 后台刷新完成回调
 * @returns {Promise<{ data: any, fromCache: boolean, stale: boolean, refreshed: boolean }>}
 */
function cachedCall(options) {
  var key = options.key;
  var ttl = options.ttl;
  var request = options.request;
  var preferCache = options.preferCache !== false;
  var forceRefresh = !!options.forceRefresh;
  var backgroundRefresh = !!options.backgroundRefresh;
  var staleOnError = options.staleOnError !== false;
  var skipCache = !!options.skipCache;
  var consumeDirtyKey = options.consumeDirtyKey || null;
  var transform = options.transform || null;
  var onCache = options.onCache || null;
  var onFresh = options.onFresh || null;

  // skipCache 模式：直接请求
  if (skipCache) {
    return doRequest(key, ttl, request, transform, consumeDirtyKey, false);
  }

  // forceRefresh 模式：必须绕过缓存
  if (forceRefresh) {
    // 尝试获取旧缓存用于 staleOnError
    var staleResult = core.getStale(key);
    var pendingKey = key + ':force';
    return doForceRequest(pendingKey, key, ttl, request, transform, consumeDirtyKey, staleResult, staleOnError);
  }

  // preferCache 模式
  if (preferCache) {
    var cacheResult = core.get(key);
    if (cacheResult.hit) {
      // 缓存命中且未过期
      if (onCache) onCache(cacheResult.data);
      if (backgroundRefresh) {
        // 后台刷新
        var bgPendingKey = key + ':normal';
        doBackgroundRequest(bgPendingKey, key, ttl, request, transform, consumeDirtyKey, onFresh);
      }
      return Promise.resolve({
        data: cacheResult.data,
        fromCache: true,
        stale: false,
        refreshed: false
      });
    }

    // 缓存未命中但可能有旧数据（过期的）
    if (cacheResult.expired && cacheResult.data) {
      // 有旧数据，先返回，后台刷新
      if (onCache) onCache(cacheResult.data);
      var bgPendingKey2 = key + ':normal';
      doBackgroundRequest(bgPendingKey2, key, ttl, request, transform, consumeDirtyKey, onFresh);
      return Promise.resolve({
        data: cacheResult.data,
        fromCache: true,
        stale: true,
        refreshed: false
      });
    }
  }

  // 无缓存可用，直接请求
  var normalPendingKey = key + ':normal';
  return doRequest(normalPendingKey, key, ttl, request, transform, consumeDirtyKey, staleOnError);
}

/**
 * 执行强制请求
 */
function doForceRequest(pendingKey, cacheKey, ttl, request, transform, consumeDirtyKey, staleResult, staleOnError) {
  if (pendingMap[pendingKey]) {
    return pendingMap[pendingKey];
  }

  var promise = request()
    .then(function(rawData) {
      var data = transform ? transform(rawData) : rawData;
      core.set(cacheKey, data, ttl);
      if (consumeDirtyKey) dirty.consume(consumeDirtyKey);
      return { data: data, fromCache: false, stale: false, refreshed: true };
    })
    .catch(function(err) {
      if (staleOnError && staleResult && staleResult.hit) {
        return { data: staleResult.data, fromCache: true, stale: true, refreshed: false };
      }
      throw err;
    })
    .then(function(result) {
      delete pendingMap[pendingKey];
      return result;
    }, function(err) {
      delete pendingMap[pendingKey];
      throw err;
    });

  pendingMap[pendingKey] = promise;
  return promise;
}

/**
 * 执行普通请求
 */
function doRequest(pendingKey, cacheKey, ttl, request, transform, consumeDirtyKey, staleOnError) {
  if (pendingMap[pendingKey]) {
    return pendingMap[pendingKey];
  }

  var staleResult = staleOnError ? core.getStale(cacheKey) : null;

  var promise = request()
    .then(function(rawData) {
      var data = transform ? transform(rawData) : rawData;
      core.set(cacheKey, data, ttl);
      if (consumeDirtyKey) dirty.consume(consumeDirtyKey);
      return { data: data, fromCache: false, stale: false, refreshed: true };
    })
    .catch(function(err) {
      if (staleOnError && staleResult && staleResult.hit) {
        return { data: staleResult.data, fromCache: true, stale: true, refreshed: false };
      }
      throw err;
    })
    .then(function(result) {
      delete pendingMap[pendingKey];
      return result;
    }, function(err) {
      delete pendingMap[pendingKey];
      throw err;
    });

  pendingMap[pendingKey] = promise;
  return promise;
}

/**
 * 后台刷新（fire and forget）
 */
function doBackgroundRequest(pendingKey, cacheKey, ttl, request, transform, consumeDirtyKey, onFresh) {
  if (pendingMap[pendingKey]) return;

  var promise = request()
    .then(function(rawData) {
      var data = transform ? transform(rawData) : rawData;
      core.set(cacheKey, data, ttl);
      if (consumeDirtyKey) dirty.consume(consumeDirtyKey);
      if (onFresh) onFresh(data);
      return data;
    })
    .catch(function() {
      // 后台刷新失败静默
    })
    .then(function(result) {
      delete pendingMap[pendingKey];
      return result;
    });

  pendingMap[pendingKey] = promise;
}

module.exports = {
  cachedCall: cachedCall
};
