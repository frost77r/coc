/**
 * 联盟(Group) 域 — 缓存与失效管理
 * 覆盖 group 所有子页面
 */

var cache = require('../../../utils/cache/index');
var cloud = require('../../../utils/cloud');
var keys = cache.keys;
var policies = cache.policies;
var dirty = cache.dirty;

// ===== 读取接口 =====

function getList(options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.groupList(),
    ttl: policies.group.list,
    request: function() { return cloud.callCloud('groupService', { action: 'listMyGroups' }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.groupList() : undefined,
    transform: function(result) { return (result && result.ok) ? (result.groups || []) : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error((arguments[0] && arguments[0].message) || '加载失败');
    return res;
  });
}

function getDetail(groupId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.groupDetail(groupId),
    ttl: policies.group.detail,
    request: function() { return cloud.callCloud('groupService', { action: 'getGroupDetail', groupId: groupId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.groupDetail(groupId) : undefined,
    transform: function(result) {
      if (!(result && result.ok)) return null;
      return normalizeDetailResult(result);
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    // 成功后同步写 members 和 clans 缓存
    if (res.refreshed && res.data) {
      cache.set(keys.groupMembers(groupId), {
        groupName: res.data.group ? res.data.group.name : '',
        myRole: res.data.myRole,
        isAdmin: res.data.isAdmin,
        members: res.data.members
      }, policies.group.members);
      cache.set(keys.groupClans(groupId), {
        myRole: res.data.myRole,
        isAdmin: res.data.isAdmin,
        clans: res.data.clans
      }, policies.group.clans);
    }
    return res;
  });
}

function getMembers(groupId, options) {
  var opts = options || {};
  // 先尝试 members 缓存
  var membersCache = cache.get(keys.groupMembers(groupId));
  if (membersCache.hit && opts.preferCache !== false && !opts.forceRefresh) {
    // 直接命中
    if (!membersCache.expired) {
      return Promise.resolve({ data: membersCache.data, fromCache: true, stale: false, refreshed: false });
    }
    // 过期但有数据，后台刷新
    var result = { data: membersCache.data, fromCache: true, stale: true, refreshed: false };
    if (opts.backgroundRefresh !== false) {
      fetchMembersFromServer(groupId, opts);
    }
    return Promise.resolve(result);
  }

  // 尝试从 detail cache 提取
  var detailCache = cache.get(keys.groupDetail(groupId));
  if (detailCache.hit && detailCache.data && opts.preferCache !== false && !opts.forceRefresh) {
    var extracted = {
      groupName: detailCache.data.group ? detailCache.data.group.name : '',
      myRole: detailCache.data.myRole,
      isAdmin: detailCache.data.isAdmin,
      members: detailCache.data.members
    };
    var result2 = { data: extracted, fromCache: true, stale: detailCache.expired, refreshed: false };
    if (detailCache.expired && opts.backgroundRefresh !== false) {
      fetchMembersFromServer(groupId, opts);
    }
    return Promise.resolve(result2);
  }

  // 无缓存，请求服务端
  return fetchMembersFromServer(groupId, opts);
}

function fetchMembersFromServer(groupId, opts) {
  opts = opts || {};
  return cache.cachedCall({
    key: keys.groupMembers(groupId),
    ttl: policies.group.members,
    request: function() { return cloud.callCloud('groupService', { action: 'getGroupDetail', groupId: groupId }); },
    preferCache: false,
    forceRefresh: true,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: keys.groupMembers(groupId),
    transform: function(result) {
      if (!(result && result.ok)) return null;
      var group = result.group;
      var myRole = result.myRole;
      var members = result.members || [];
      var isAdmin = myRole === 'leader' || myRole === 'deputy';
      return {
        groupName: group ? group.name : '',
        myRole: myRole,
        isAdmin: isAdmin,
        members: members
      };
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    // 同步更新 detail cache 中的 members
    if (res.refreshed) {
      var detailCache = cache.get(keys.groupDetail(groupId));
      if (detailCache.hit && detailCache.data) {
        var updated = {};
        for (var k in detailCache.data) { updated[k] = detailCache.data[k]; }
        updated.members = res.data.members;
        updated.myRole = res.data.myRole;
        updated.isAdmin = res.data.isAdmin;
        cache.set(keys.groupDetail(groupId), updated, policies.group.detail);
      }
    }
    return res;
  });
}

function getClans(groupId, options) {
  var opts = options || {};
  var clansCache = cache.get(keys.groupClans(groupId));
  if (clansCache.hit && opts.preferCache !== false && !opts.forceRefresh) {
    if (!clansCache.expired) {
      return Promise.resolve({ data: clansCache.data, fromCache: true, stale: false, refreshed: false });
    }
    var result = { data: clansCache.data, fromCache: true, stale: true, refreshed: false };
    if (opts.backgroundRefresh !== false) {
      fetchClansFromServer(groupId, opts);
    }
    return Promise.resolve(result);
  }

  var detailCache = cache.get(keys.groupDetail(groupId));
  if (detailCache.hit && detailCache.data && opts.preferCache !== false && !opts.forceRefresh) {
    var extracted = {
      myRole: detailCache.data.myRole,
      isAdmin: detailCache.data.isAdmin,
      clans: detailCache.data.clans
    };
    var result2 = { data: extracted, fromCache: true, stale: detailCache.expired, refreshed: false };
    if (detailCache.expired && opts.backgroundRefresh !== false) {
      fetchClansFromServer(groupId, opts);
    }
    return Promise.resolve(result2);
  }

  return fetchClansFromServer(groupId, opts);
}

function fetchClansFromServer(groupId, opts) {
  opts = opts || {};
  return cache.cachedCall({
    key: keys.groupClans(groupId),
    ttl: policies.group.clans,
    request: function() { return cloud.callCloud('groupService', { action: 'getGroupDetail', groupId: groupId }); },
    preferCache: false,
    forceRefresh: true,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: keys.groupClans(groupId),
    transform: function(result) {
      if (!(result && result.ok)) return null;
      var myRole = result.myRole;
      var clans = result.clans || [];
      var isAdmin = myRole === 'leader' || myRole === 'deputy';
      return { myRole: myRole, isAdmin: isAdmin, clans: clans };
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    if (res.refreshed) {
      var detailCache = cache.get(keys.groupDetail(groupId));
      if (detailCache.hit && detailCache.data) {
        var updated = {};
        for (var k in detailCache.data) { updated[k] = detailCache.data[k]; }
        updated.clans = res.data.clans;
        updated.myRole = res.data.myRole;
        updated.isAdmin = res.data.isAdmin;
        cache.set(keys.groupDetail(groupId), updated, policies.group.detail);
      }
    }
    return res;
  });
}

function getRequests(groupId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.groupRequests(groupId),
    ttl: policies.group.requests,
    request: function() { return cloud.callCloud('groupService', { action: 'listJoinRequests', groupId: groupId, status: 'pending' }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.groupRequests(groupId) : undefined,
    transform: function(result) {
      if (!(result && result.ok)) return null;
      return { requests: result.requests || [] };
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function searchGroups(keyword, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.groupSearch(keyword),
    ttl: policies.group.search,
    request: function() { return cloud.callCloud('groupService', { action: 'searchGroupByTag', groupTag: keyword }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: false,
    transform: function(result) { return result; }
  });
}

// ===== 失效接口 =====

function invalidateList() {
  cache.remove(keys.groupList());
  dirty.mark(keys.groupList());
}

function invalidateGroup(groupId) {
  cache.remove(keys.groupDetail(groupId));
  cache.remove(keys.groupMembers(groupId));
  cache.remove(keys.groupClans(groupId));
  cache.remove(keys.groupRequests(groupId));
  dirty.mark(keys.groupDetail(groupId));
  dirty.mark(keys.groupMembers(groupId));
  dirty.mark(keys.groupClans(groupId));
  dirty.mark(keys.groupRequests(groupId));
}

function invalidateMembers(groupId) {
  cache.remove(keys.groupMembers(groupId));
  cache.remove(keys.groupDetail(groupId));
  dirty.mark(keys.groupMembers(groupId));
  dirty.mark(keys.groupDetail(groupId));
}

function invalidateClans(groupId) {
  cache.remove(keys.groupClans(groupId));
  cache.remove(keys.groupDetail(groupId));
  dirty.mark(keys.groupClans(groupId));
  dirty.mark(keys.groupDetail(groupId));
}

function invalidateRequests(groupId) {
  cache.remove(keys.groupRequests(groupId));
  dirty.mark(keys.groupRequests(groupId));
}

function invalidateSearch(keyword) {
  cache.remove(keys.groupSearch(keyword));
}

// ===== 工具函数 =====

var ROLE_TEXT_MAP = { leader: '首领', deputy: '副手', member: '成员' };
var TYPE_TEXT_MAP = { main: '总部', branch: '分部' };

function normalizeDetailResult(result) {
  var group = result.group;
  var myRole = result.myRole;
  var members = result.members || [];
  var clans = result.clans || [];
  var isAdmin = myRole === 'leader' || myRole === 'deputy';

  var normalizedMembers = members.map(function(m) {
    return Object.assign({}, m, {
      roleText: ROLE_TEXT_MAP[m.role] || m.role,
      displayName: m.displayName || m.nickName || m.playerName || ''
    });
  });

  var normalizedClans = clans.map(function(c) {
    return Object.assign({}, c, { typeText: TYPE_TEXT_MAP[c.type] || c.type });
  });

  return {
    group: group,
    myRole: myRole,
    members: normalizedMembers,
    clans: normalizedClans,
    isAdmin: isAdmin,
    pendingRequestCount: result.pendingRequestCount || 0
  };
}


function getOpenEvent(groupId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueOpenEvent(groupId),
    ttl: policies.league.openEvent,
    request: function() { return cloud.callCloud('leagueService', { action: 'getOpenMonthlyLeague', groupId: groupId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueOpenEvent(groupId) : undefined,
    transform: function(result) { return (result && result.ok) ? result : null; }
  });
}

module.exports = {
  getList: getList,
  getDetail: getDetail,
  getMembers: getMembers,
  getClans: getClans,
  getRequests: getRequests,
  searchGroups: searchGroups,

  invalidateList: invalidateList,
  invalidateGroup: invalidateGroup,
  invalidateMembers: invalidateMembers,
  invalidateClans: invalidateClans,
  invalidateRequests: invalidateRequests,
  invalidateSearch: invalidateSearch,

  normalizeDetailResult: normalizeDetailResult,
  getOpenEvent: getOpenEvent
};
