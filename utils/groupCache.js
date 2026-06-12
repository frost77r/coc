/**
 * 联盟(group) 相关缓存管理
 * 复用 utils/cache.js 的 getCache/setCache/removeCache
 */

var cache = require('./cache');
var CACHE_PREFIX = 'coc_cache_';

// ============ TTL ============

var GROUP_LIST_TTL = 5 * 60 * 1000;
var GROUP_DETAIL_TTL = 3 * 60 * 1000;
var GROUP_MEMBERS_TTL = 2 * 60 * 1000;
var GROUP_CLANS_TTL = 5 * 60 * 1000;
var GROUP_REQUESTS_TTL = 1 * 60 * 1000;

// ============ Key 生成 ============

function makeGroupListKey() {
  return CACHE_PREFIX + 'group_list';
}

function makeGroupDetailKey(groupId) {
  return CACHE_PREFIX + 'group_detail_' + normalizeId(groupId);
}

function makeGroupMembersKey(groupId) {
  return CACHE_PREFIX + 'group_members_' + normalizeId(groupId);
}

function makeGroupClansKey(groupId) {
  return CACHE_PREFIX + 'group_clans_' + normalizeId(groupId);
}

function makeGroupRequestsKey(groupId) {
  return CACHE_PREFIX + 'group_requests_' + normalizeId(groupId);
}

function normalizeId(id) {
  if (!id) return 'default';
  return String(id).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

// ============ List ============

function getGroupListCache() {
  return cache.getCache(makeGroupListKey());
}

function setGroupListCache(data) {
  cache.setCache(makeGroupListKey(), data, GROUP_LIST_TTL);
}

function removeGroupListCache() {
  cache.removeCache(makeGroupListKey());
}

// ============ Detail ============

function getGroupDetailCache(groupId) {
  return cache.getCache(makeGroupDetailKey(groupId));
}

function setGroupDetailCache(groupId, data) {
  cache.setCache(makeGroupDetailKey(groupId), data, GROUP_DETAIL_TTL);
}

function removeGroupDetailCache(groupId) {
  cache.removeCache(makeGroupDetailKey(groupId));
}

// ============ Members ============

function getGroupMembersCache(groupId) {
  return cache.getCache(makeGroupMembersKey(groupId));
}

function setGroupMembersCache(groupId, data) {
  cache.setCache(makeGroupMembersKey(groupId), data, GROUP_MEMBERS_TTL);
}

function removeGroupMembersCache(groupId) {
  cache.removeCache(makeGroupMembersKey(groupId));
}

// ============ Clans ============

function getGroupClansCache(groupId) {
  return cache.getCache(makeGroupClansKey(groupId));
}

function setGroupClansCache(groupId, data) {
  cache.setCache(makeGroupClansKey(groupId), data, GROUP_CLANS_TTL);
}

function removeGroupClansCache(groupId) {
  cache.removeCache(makeGroupClansKey(groupId));
}

// ============ Requests ============

function getGroupRequestsCache(groupId) {
  return cache.getCache(makeGroupRequestsKey(groupId));
}

function setGroupRequestsCache(groupId, data) {
  cache.setCache(makeGroupRequestsKey(groupId), data, GROUP_REQUESTS_TTL);
}

function removeGroupRequestsCache(groupId) {
  cache.removeCache(makeGroupRequestsKey(groupId));
}

// ============ 批量失效 ============

function removeGroupAllCache(groupId) {
  removeGroupDetailCache(groupId);
  removeGroupMembersCache(groupId);
  removeGroupClansCache(groupId);
  removeGroupRequestsCache(groupId);
}

function removeAllGroupCache() {
  removeGroupListCache();
}

// ============ Dirty 标记管理 ============

function getGlobalData() {
  try {
    var app = getApp();
    if (!app) return {};
    if (!app.globalData) app.globalData = {};
    return app.globalData;
  } catch (e) {
    return {};
  }
}

function ensureDirtyMaps() {
  var gd = getGlobalData();
  if (!gd.groupDetailDirtyMap) gd.groupDetailDirtyMap = {};
  if (!gd.groupMembersDirtyMap) gd.groupMembersDirtyMap = {};
  if (!gd.groupClansDirtyMap) gd.groupClansDirtyMap = {};
  if (!gd.groupRequestsDirtyMap) gd.groupRequestsDirtyMap = {};
}

function markGroupListDirty() {
  var gd = getGlobalData();
  gd.groupListDirty = true;
}

function markGroupDetailDirty(groupId) {
  ensureDirtyMaps();
  getGlobalData().groupDetailDirtyMap[groupId] = true;
}

function markGroupMembersDirty(groupId) {
  ensureDirtyMaps();
  getGlobalData().groupMembersDirtyMap[groupId] = true;
}

function markGroupClansDirty(groupId) {
  ensureDirtyMaps();
  getGlobalData().groupClansDirtyMap[groupId] = true;
}

function markGroupRequestsDirty(groupId) {
  ensureDirtyMaps();
  getGlobalData().groupRequestsDirtyMap[groupId] = true;
}

// peek: 只读不消费，用于 onShow 判断
function peekGroupListDirty() {
  var gd = getGlobalData();
  return !!gd.groupListDirty;
}

function peekGroupDetailDirty(groupId) {
  ensureDirtyMaps();
  return !!getGlobalData().groupDetailDirtyMap[groupId];
}

function peekGroupMembersDirty(groupId) {
  ensureDirtyMaps();
  return !!getGlobalData().groupMembersDirtyMap[groupId];
}

function peekGroupClansDirty(groupId) {
  ensureDirtyMaps();
  return !!getGlobalData().groupClansDirtyMap[groupId];
}

function peekGroupRequestsDirty(groupId) {
  ensureDirtyMaps();
  return !!getGlobalData().groupRequestsDirtyMap[groupId];
}

// consume: 读并清除，仅在请求真正发出后调用
function consumeGroupListDirty() {
  var gd = getGlobalData();
  var val = !!gd.groupListDirty;
  gd.groupListDirty = false;
  return val;
}

function consumeGroupDetailDirty(groupId) {
  ensureDirtyMaps();
  var map = getGlobalData().groupDetailDirtyMap;
  var val = !!map[groupId];
  map[groupId] = false;
  return val;
}

function consumeGroupMembersDirty(groupId) {
  ensureDirtyMaps();
  var map = getGlobalData().groupMembersDirtyMap;
  var val = !!map[groupId];
  map[groupId] = false;
  return val;
}

function consumeGroupClansDirty(groupId) {
  ensureDirtyMaps();
  var map = getGlobalData().groupClansDirtyMap;
  var val = !!map[groupId];
  map[groupId] = false;
  return val;
}

function consumeGroupRequestsDirty(groupId) {
  ensureDirtyMaps();
  var map = getGlobalData().groupRequestsDirtyMap;
  var val = !!map[groupId];
  map[groupId] = false;
  return val;
}

module.exports = {
  GROUP_LIST_TTL: GROUP_LIST_TTL,
  GROUP_DETAIL_TTL: GROUP_DETAIL_TTL,
  GROUP_MEMBERS_TTL: GROUP_MEMBERS_TTL,
  GROUP_CLANS_TTL: GROUP_CLANS_TTL,
  GROUP_REQUESTS_TTL: GROUP_REQUESTS_TTL,

  getGroupListCache: getGroupListCache,
  setGroupListCache: setGroupListCache,
  removeGroupListCache: removeGroupListCache,

  getGroupDetailCache: getGroupDetailCache,
  setGroupDetailCache: setGroupDetailCache,
  removeGroupDetailCache: removeGroupDetailCache,

  getGroupMembersCache: getGroupMembersCache,
  setGroupMembersCache: setGroupMembersCache,
  removeGroupMembersCache: removeGroupMembersCache,

  getGroupClansCache: getGroupClansCache,
  setGroupClansCache: setGroupClansCache,
  removeGroupClansCache: removeGroupClansCache,

  getGroupRequestsCache: getGroupRequestsCache,
  setGroupRequestsCache: setGroupRequestsCache,
  removeGroupRequestsCache: removeGroupRequestsCache,

  removeGroupAllCache: removeGroupAllCache,
  removeAllGroupCache: removeAllGroupCache,

  markGroupListDirty: markGroupListDirty,
  markGroupDetailDirty: markGroupDetailDirty,
  markGroupMembersDirty: markGroupMembersDirty,
  markGroupClansDirty: markGroupClansDirty,
  markGroupRequestsDirty: markGroupRequestsDirty,

  peekGroupListDirty: peekGroupListDirty,
  peekGroupDetailDirty: peekGroupDetailDirty,
  peekGroupMembersDirty: peekGroupMembersDirty,
  peekGroupClansDirty: peekGroupClansDirty,
  peekGroupRequestsDirty: peekGroupRequestsDirty,

  consumeGroupListDirty: consumeGroupListDirty,
  consumeGroupDetailDirty: consumeGroupDetailDirty,
  consumeGroupMembersDirty: consumeGroupMembersDirty,
  consumeGroupClansDirty: consumeGroupClansDirty,
  consumeGroupRequestsDirty: consumeGroupRequestsDirty
};
