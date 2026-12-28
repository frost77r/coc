/**
 * 联赛(League) 域 — 缓存与失效管理
 * 覆盖 league 所有子页面
 */

var cache = require('../../../utils/cache/index');
var cloud = require('../../../utils/cloud');
var keys = cache.keys;
var policies = cache.policies;
var dirty = cache.dirty;

// ===== 读取接口 =====

function getSetupStatus(groupId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueSetup(groupId),
    ttl: policies.league.setup,
    request: function() { return cloud.callCloud('leagueService', { action: 'getLeagueSetupStatus', groupId: groupId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueSetup(groupId) : undefined,
    transform: function(result) { return (result && result.ok) ? result : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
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

function getEvents(groupId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueEvents(groupId),
    ttl: policies.league.events,
    request: function() { return cloud.callCloud('leagueService', { action: 'listMyManagedEvents', groupId: groupId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueEvents(groupId) : undefined,
    transform: function(result) { return (result && result.ok) ? (result.events || []) : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getEvent(eventId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueEvent(eventId),
    ttl: policies.league.event,
    request: function() { return cloud.callCloud('leagueService', { action: 'getEvent', eventId: eventId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueEvent(eventId) : undefined,
    transform: function(result) { return (result && result.ok) ? (result.event || result) : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getSignups(eventId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueSignups(eventId),
    ttl: policies.league.signups,
    request: function() { return cloud.callCloud('leagueService', { action: 'listEventSignups', eventId: eventId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueSignups(eventId) : undefined,
    transform: function(result) { return (result && result.ok) ? (result.signups || []) : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getRoster(eventId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueRoster(eventId),
    ttl: policies.league.roster,
    request: function() { return cloud.callCloud('leagueService', { action: 'listEventSignups', eventId: eventId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueRoster(eventId) : undefined,
    transform: function(result) { return (result && result.ok) ? (result.signups || []) : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getMySignupStatus(eventId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueMySignup(eventId),
    ttl: policies.league.mySignup,
    request: function() { return cloud.callCloud('leagueService', { action: 'getMySignupStatus', eventId: eventId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueMySignup(eventId) : undefined,
    transform: function(result) { return result; }
  });
}

function getMySignups(eventId, groupId, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueMySignups(eventId),
    ttl: policies.league.mySignups,
    request: function() { return cloud.callCloud('signupService', { action: 'getMySignups', eventId: eventId, groupId: groupId }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueMySignups(eventId) : undefined,
    transform: function(result) { return (result && result.ok) ? (result.records || []) : null; }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getStats(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueStats(clanTag),
    ttl: policies.league.stats,
    request: function() { return cloud.callCloud('cocApiService', { action: 'getLeagueGroup', tag: clanTag }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.leagueStats(clanTag) : undefined,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

// ===== 失效接口 =====

function invalidateSetup(groupId) {
  cache.remove(keys.leagueSetup(groupId));
  dirty.mark(keys.leagueSetup(groupId));
}

function invalidateOpenEvent(groupId) {
  cache.remove(keys.leagueOpenEvent(groupId));
  dirty.mark(keys.leagueOpenEvent(groupId));
}

function invalidateEvents(groupId) {
  cache.remove(keys.leagueEvents(groupId));
  dirty.mark(keys.leagueEvents(groupId));
}

function invalidateEvent(eventId) {
  cache.remove(keys.leagueEvent(eventId));
  dirty.mark(keys.leagueEvent(eventId));
}

function invalidateSignups(eventId) {
  cache.remove(keys.leagueSignups(eventId));
  dirty.mark(keys.leagueSignups(eventId));
}

function invalidateRoster(eventId) {
  cache.remove(keys.leagueRoster(eventId));
  dirty.mark(keys.leagueRoster(eventId));
}

function invalidateMySignup(eventId) {
  cache.remove(keys.leagueMySignup(eventId));
  dirty.mark(keys.leagueMySignup(eventId));
}

function invalidateMySignups(eventId) {
  cache.remove(keys.leagueMySignups(eventId));
  dirty.mark(keys.leagueMySignups(eventId));
}

function invalidateStats(clanTag) {
  cache.remove(keys.leagueStats(clanTag));
  dirty.mark(keys.leagueStats(clanTag));
}

// ===== 批量失效 =====

/** 开启/关闭/编辑联赛后 */
function invalidateLeagueChanged(groupId, eventId) {
  invalidateSetup(groupId);
  invalidateOpenEvent(groupId);
  invalidateEvents(groupId);
  if (eventId) {
    invalidateEvent(eventId);
    invalidateRoster(eventId);
    invalidateSignups(eventId);
  }
}

/** 报名/取消/修改报名后 */
function invalidateSignupChanged(eventId) {
  invalidateSignups(eventId);
  invalidateRoster(eventId);
  invalidateMySignup(eventId);
}

function invalidateAfterSignupSubmit(eventId) {
  invalidateSignups(eventId);
  invalidateRoster(eventId);
  invalidateMySignup(eventId);
  invalidateMySignups(eventId);
}

/** 分配成员后 */
function invalidateAssignmentChanged(eventId) {
  invalidateSignups(eventId);
  invalidateRoster(eventId);
  invalidateMySignup(eventId);
}

/** 发布/锁定名单后 */
function invalidateRosterPublished(eventId) {
  invalidateEvent(eventId);
  invalidateRoster(eventId);
  invalidateMySignup(eventId);
}


function getGroupList(options) {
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
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

module.exports = {
  getSetupStatus: getSetupStatus,
  getOpenEvent: getOpenEvent,
  getEvents: getEvents,
  getEvent: getEvent,
  getSignups: getSignups,
  getRoster: getRoster,
  getMySignupStatus: getMySignupStatus,
  getMySignups: getMySignups,
  getStats: getStats,

  invalidateSetup: invalidateSetup,
  invalidateOpenEvent: invalidateOpenEvent,
  invalidateEvents: invalidateEvents,
  invalidateEvent: invalidateEvent,
  invalidateSignups: invalidateSignups,
  invalidateRoster: invalidateRoster,
  invalidateMySignup: invalidateMySignup,
  invalidateMySignups: invalidateMySignups,
  invalidateStats: invalidateStats,

  invalidateLeagueChanged: invalidateLeagueChanged,
  invalidateSignupChanged: invalidateSignupChanged,
  invalidateAfterSignupSubmit: invalidateAfterSignupSubmit,
  invalidateAssignmentChanged: invalidateAssignmentChanged,
  invalidateRosterPublished: invalidateRosterPublished,
  getGroupList: getGroupList
};
