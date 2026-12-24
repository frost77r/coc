/**
 * 绑定(Binding) 域 — 缓存与失效管理
 * 覆盖 binding/manage, binding/add, me/index, index/index
 */

var cache = require('../index');
var cloud = require('../../cloud');
var keys = cache.keys;
var policies = cache.policies;
var dirty = cache.dirty;

// ===== 读取接口 =====

function getPlayers(options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.bindingPlayers(),
    ttl: policies.binding.players,
    request: function() { return cloud.callCloud('accountService', { action: 'listPlayers' }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.bindingPlayers() : undefined,
    transform: function(result) {
      if (result && result.ok) {
        var defaultTag = result.defaultPlayerTag || '';
        return (result.players || []).map(function(p) {
          var isDef = !!(p.isDefault || (defaultTag && p.playerTag === defaultTag));
          return Object.assign({}, p, { isDefault: isDef });
        });
      }
      return null;
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getClans(options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.bindingClans(),
    ttl: policies.binding.clans,
    request: function() { return cloud.callCloud('clanService', { action: 'listClans' }); },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    consumeDirtyKey: opts.forceRefresh ? keys.bindingClans() : undefined,
    transform: function(result) {
      if (result && result.ok) {
        var defaultTag = result.defaultClanTag || '';
        return (result.clans || []).map(function(c) {
          var isDef = !!(c.isDefault || (defaultTag && c.clanTag === defaultTag));
          return Object.assign({}, c, { isDefault: isDef });
        });
      }
      return null;
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

// ===== 失效接口 =====

function invalidatePlayers() {
  cache.remove(keys.bindingPlayers());
  dirty.mark(keys.bindingPlayers());
}

function invalidateClans() {
  cache.remove(keys.bindingClans());
  dirty.mark(keys.bindingClans());
}

function invalidateAll() {
  invalidatePlayers();
  invalidateClans();
}

function peekPlayersDirty() {
  return dirty.peek(keys.bindingPlayers());
}

function peekClansDirty() {
  return dirty.peek(keys.bindingClans());
}

module.exports = {
  getPlayers: getPlayers,
  getClans: getClans,
  invalidatePlayers: invalidatePlayers,
  invalidateClans: invalidateClans,
  invalidateAll: invalidateAll,
  peekPlayersDirty: peekPlayersDirty,
  peekClansDirty: peekClansDirty
};
