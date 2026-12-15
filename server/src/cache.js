'use strict';
/**
 * 内存缓存（本阶段替代原 coc_api_cache 集合）。
 * 单进程、重启即失；条数上限防内存膨胀，超限淘汰最旧。
 * 后续数据层阶段可换 PostgreSQL coc_api_cache 表，接口保持 get/set。
 */
const config = require('./config');

const store = new Map(); // key -> { payload, fetchedAtMs, expiresAtMs }

function get(key) {
  const entry = store.get(key);
  if (!entry) return null;
  // 刷新 LRU 顺序
  store.delete(key);
  store.set(key, entry);
  return entry;
}

function set(key, payload, ttlMs) {
  const now = Date.now();
  if (store.has(key)) store.delete(key);
  store.set(key, { payload, fetchedAtMs: now, expiresAtMs: now + ttlMs });
  while (store.size > config.cacheMaxEntries) {
    store.delete(store.keys().next().value);
  }
}

function size() { return store.size; }

module.exports = { get, set, size };
