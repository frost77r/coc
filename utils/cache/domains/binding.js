/**
 * 绑定(Binding) 域 — 双服统一缓存与失效管理
 * 合并国际服云端绑定账号（region: 'global'）与国服本地 JSON 账号（region: 'cn'）
 * 覆盖 binding/manage, binding/add, me/index, index/index, tools 及全套工具页
 */

var cache = require('../index');
var cloud = require('../../cloud');
var cnStore = require('../../cnAccountStore');
var storageKeys = require('../../storageKeys');
var keys = cache.keys;
var policies = cache.policies;
var dirty = cache.dirty;

function mergeDualServerPlayers(globalList) {
  var globals = (globalList || []).map(function(p) {
    return Object.assign({}, p, {
      region: 'global',
      regionText: '国际服',
      isCn: false
    });
  });

  var cnList = cnStore.listAccounts();
  var merged = globals.concat(cnList);
  if (merged.length === 0) return [];

  var activeMeta = cnStore.getActiveDefaultMeta();
  var activeTag = activeMeta ? cnStore.normalizeTag(activeMeta.playerTag) : '';
  var activeHit = activeTag && merged.some(function(p) {
    return cnStore.normalizeTag(p.playerTag) === activeTag;
  });

  var activeRegion = activeMeta && activeMeta.region ? activeMeta.region : '';
  if (activeHit) {
    return merged.map(function(p) {
      var sameTag = cnStore.normalizeTag(p.playerTag) === activeTag;
      var sameRegion = !activeRegion || p.region === activeRegion;
      return Object.assign({}, p, { isDefault: sameTag && sameRegion });
    });
  }

  // 未显式切换过时：沿用国际服云端默认号，否则取首个可用账号
  var hasDefault = merged.some(function(p) { return !!p.isDefault; });
  if (!hasDefault) {
    merged[0] = Object.assign({}, merged[0], { isDefault: true });
  }
  return merged;
}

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
    if (res.data === null) {
      var cnOnly = mergeDualServerPlayers([]);
      if (cnOnly.length > 0) return { data: cnOnly, fromCache: true };
      throw new Error('加载失败');
    }
    // 先记录国际服账号标签，并清理此前误导入的同标签国服记录，避免切换时串号
    var removedConflicts = cnStore.syncKnownGlobalPlayers(res.data);
    if (removedConflicts.length) {
      try { wx.showToast({ title: '已移除与国际服重复的国服记录', icon: 'none' }); } catch (e) {}
    }
    return Object.assign({}, res, {
      data: mergeDualServerPlayers(res.data)
    });
  }, function(err) {
    // 断网或云端不可用时，若存在国服本地账号仍可正常使用
    var cnOnly = mergeDualServerPlayers([]);
    if (cnOnly.length > 0) return { data: cnOnly, fromCache: true };
    throw err;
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

// 统一设置当前默认账号（兼容国际服与国服）
function setActiveDefaultPlayer(player) {
  if (!player || !player.playerTag) {
    return Promise.reject(new Error('无效账号'));
  }
  // 以账号自带的服区为准；仅在缺失服区信息时才按标签回查，避免同标签串号
  var hasRegion = player.region === 'cn' || player.region === 'global' || typeof player.isCn === 'boolean';
  var isCn = hasRegion
    ? !!(player.isCn || player.region === 'cn')
    : cnStore.isCnAccount(player.playerTag);
  var region = isCn ? 'cn' : 'global';
  var normalized = Object.assign({}, player, {
    region: region,
    regionText: isCn ? '国服' : '国际服',
    isCn: isCn,
    isDefault: true
  });

  if (isCn) {
    cnStore.setActiveDefaultMeta(normalized.playerTag, 'cn');
    try { wx.setStorageSync(storageKeys.DEFAULT_PLAYER, normalized); } catch (e) {}
    invalidatePlayers();
    return Promise.resolve({ ok: true, player: normalized });
  }

  return cloud.callCloud('accountService', {
    action: 'setDefaultPlayer',
    playerTag: normalized.playerTag
  }).then(function(res) {
    var result = (res && res.result) ? res.result : res;
    if (!result || !result.ok) {
      throw new Error((result && result.message) || '切换失败');
    }
    // 切换至国际服账号时，同步清理可能残留的同标签国服误导入记录
    if (cnStore.isCnAccount(normalized.playerTag)) {
      cnStore.removeAccount(normalized.playerTag);
    }
    cnStore.setActiveDefaultMeta(normalized.playerTag, 'global');
    try { wx.setStorageSync(storageKeys.DEFAULT_PLAYER, normalized); } catch (e) {}
    invalidatePlayers();
    return { ok: true, player: normalized };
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
  setActiveDefaultPlayer: setActiveDefaultPlayer,
  invalidatePlayers: invalidatePlayers,
  invalidateClans: invalidateClans,
  invalidateAll: invalidateAll,
  peekPlayersDirty: peekPlayersDirty,
  peekClansDirty: peekClansDirty
};
