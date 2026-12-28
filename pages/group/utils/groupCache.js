/**
 * 联盟(group) 相关缓存管理（随 pages/group 分包打包）
 * 内部调用 utils/cache 体系，供分包内页面复用
 */

var core = require('../../../utils/cache/core');
var keys = require('../../../utils/cache/keys');
var policies = require('../../../utils/cache/policies');
var dirty = require('../../../utils/cache/dirty');

// ============ TTL（导出供兼容） ============

var GROUP_LIST_TTL = policies.group.list;
var GROUP_DETAIL_TTL = policies.group.detail;
var GROUP_MEMBERS_TTL = policies.group.members;
var GROUP_CLANS_TTL = policies.group.clans;
var GROUP_REQUESTS_TTL = policies.group.requests;

// ============ List ============

function getGroupListCache() {
  return core.get(keys.groupList());
}

function setGroupListCache(data) {
  core.set(keys.groupList(), data, GROUP_LIST_TTL);
}

function removeGroupListCache() {
  core.remove(keys.groupList());
}

// ============ Detail ============

function getGroupDetailCache(groupId) {
  return core.get(keys.groupDetail(groupId));
}

function setGroupDetailCache(groupId, data) {
  core.set(keys.groupDetail(groupId), data, GROUP_DETAIL_TTL);
}

function removeGroupDetailCache(groupId) {
  core.remove(keys.groupDetail(groupId));
}

// ============ Members ============

function getGroupMembersCache(groupId) {
  return core.get(keys.groupMembers(groupId));
}

function setGroupMembersCache(groupId, data) {
  core.set(keys.groupMembers(groupId), data, GROUP_MEMBERS_TTL);
}

function removeGroupMembersCache(groupId) {
  core.remove(keys.groupMembers(groupId));
}

// ============ Clans ============

function getGroupClansCache(groupId) {
  return core.get(keys.groupClans(groupId));
}

function setGroupClansCache(groupId, data) {
  core.set(keys.groupClans(groupId), data, GROUP_CLANS_TTL);
}

function removeGroupClansCache(groupId) {
  core.remove(keys.groupClans(groupId));
}

// ============ Requests ============

function getGroupRequestsCache(groupId) {
  return core.get(keys.groupRequests(groupId));
}

function setGroupRequestsCache(groupId, data) {
  core.set(keys.groupRequests(groupId), data, GROUP_REQUESTS_TTL);
}

function removeGroupRequestsCache(groupId) {
  core.remove(keys.groupRequests(groupId));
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

// ============ Dirty 标记管理（委托给 dirty.js） ============

function markGroupListDirty() {
  dirty.mark(keys.groupList());
}

function markGroupDetailDirty(groupId) {
  dirty.mark(keys.groupDetail(groupId));
}

function markGroupMembersDirty(groupId) {
  dirty.mark(keys.groupMembers(groupId));
}

function markGroupClansDirty(groupId) {
  dirty.mark(keys.groupClans(groupId));
}

function markGroupRequestsDirty(groupId) {
  dirty.mark(keys.groupRequests(groupId));
}

function peekGroupListDirty() {
  return dirty.peek(keys.groupList());
}

function peekGroupDetailDirty(groupId) {
  return dirty.peek(keys.groupDetail(groupId));
}

function peekGroupMembersDirty(groupId) {
  return dirty.peek(keys.groupMembers(groupId));
}

function peekGroupClansDirty(groupId) {
  return dirty.peek(keys.groupClans(groupId));
}

function peekGroupRequestsDirty(groupId) {
  return dirty.peek(keys.groupRequests(groupId));
}

function consumeGroupListDirty() {
  return dirty.consume(keys.groupList());
}

function consumeGroupDetailDirty(groupId) {
  return dirty.consume(keys.groupDetail(groupId));
}

function consumeGroupMembersDirty(groupId) {
  return dirty.consume(keys.groupMembers(groupId));
}

function consumeGroupClansDirty(groupId) {
  return dirty.consume(keys.groupClans(groupId));
}

function consumeGroupRequestsDirty(groupId) {
  return dirty.consume(keys.groupRequests(groupId));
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
