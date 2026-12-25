/**
 * COC API 域 — 缓存与失效管理
 * 覆盖所有 COC 游戏数据
 */

var cache = require('../index');
var cloud = require('../../cloud');
var cnStore = require('../../cnAccountStore');
var keys = cache.keys;
var policies = cache.policies;

// ===== 玩家 =====

function getPlayerFull(playerTag, options) {
  var opts = options || {};
  var cnPlayer = cnStore.getAdaptedPlayer(playerTag);
  if (cnPlayer) {
    return Promise.resolve({ data: cnPlayer, fromCache: true, isCn: true });
  }
  return cache.cachedCall({
    key: keys.playerFull(playerTag),
    ttl: policies.coc.playerFull,
    request: function() {
      return cloud.callCloud('accountService', {
        action: 'getPlayerFull',
        playerTag: playerTag,
        forceRefresh: !!opts.forceRefresh
      });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getPlayerBattleLog(playerTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.playerBattleLog(playerTag),
    ttl: policies.coc.playerBattleLog,
    request: function() {
      return cloud.callCloud('rankService', {
        action: 'syncRankLogs',
        playerTag: playerTag,
        forceRefresh: !!opts.forceRefresh
      });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) { return result; }
  });
}

function getPlayerLeagueHistory(playerTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.playerLeagueHistory(playerTag),
    ttl: policies.coc.playerLeagueHistory,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getPlayerLeagueHistory', playerTag: playerTag });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) { return result; }
  });
}

// ===== 部落 =====

function getClanFull(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.clanFull(clanTag),
    ttl: policies.coc.clanFull,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getClan', tag: clanTag });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  }).then(function(res) {
    if (res.data === null) throw new Error('加载失败');
    return res;
  });
}

function getClanMembers(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.clanMembers(clanTag),
    ttl: policies.coc.clanMembers,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getMembers', tag: clanTag });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

// ===== 战争 =====

function getCurrentWar(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.currentWar(clanTag),
    ttl: policies.coc.currentWar,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getCurrentWar', tag: clanTag });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

function getWarLog(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.warLog(clanTag),
    ttl: policies.coc.warLog,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getWarLog', tag: clanTag, limit: (opts && opts.limit) || 10 });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

function getCapitalRaid(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.capitalRaid(clanTag),
    ttl: policies.coc.capitalRaid,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getCapitalRaidSeasons', tag: clanTag, limit: (opts && opts.limit) || 10 });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

// ===== CWL =====

function getLeagueGroup(clanTag, options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.leagueGroup(clanTag),
    ttl: policies.coc.leagueGroup,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getLeagueGroup', tag: clanTag });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    backgroundRefresh: !!opts.backgroundRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

function getLeagueWar(warTag, options) {
  var opts = options || {};
  // 先读缓存判断 war state 来决定 TTL
  var cached = cache.get(keys.leagueWar(warTag));
  var ttl = policies.coc.leagueWarLive;
  if (cached.hit && cached.data && cached.data.state === 'warEnded') {
    ttl = policies.coc.leagueWarEnded;
  }

  return cache.cachedCall({
    key: keys.leagueWar(warTag),
    ttl: ttl,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getLeagueWar', warTag: warTag });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) {
        var warData = result.data || result;
        // 根据 state 动态调整 TTL（通过重写缓存）
        if (warData && (warData.state === 'warEnded' || warData.state === 'ended')) {
          cache.set(keys.leagueWar(warTag), warData, policies.coc.leagueWarEnded);
        }
        return warData;
      }
      return null;
    }
  });
}

// ===== 其他 =====

function getLabels(type, options) {
  var opts = options || {};
  var cacheKey = type === 'clan' ? keys.clanLabels() : keys.playerLabels();
  var action = type === 'clan' ? 'getClanLabels' : 'getPlayerLabels';

  return cache.cachedCall({
    key: cacheKey,
    ttl: policies.coc.labels,
    request: function() {
      return cloud.callCloud('cocApiService', { action: action, limit: 100 });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result.items || result;
      return null;
    }
  });
}

function getLocations(options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.locations(),
    ttl: policies.coc.locations,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getLocations', limit: 300 });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result.items || result;
      return null;
    }
  });
}

function getGoldPass(options) {
  var opts = options || {};
  return cache.cachedCall({
    key: keys.goldPass(),
    ttl: policies.coc.goldPass,
    request: function() {
      return cloud.callCloud('cocApiService', { action: 'getGoldPassSeason' });
    },
    preferCache: opts.preferCache !== false,
    forceRefresh: !!opts.forceRefresh,
    staleOnError: opts.staleOnError !== false,
    transform: function(result) {
      if (result && result.ok) return result.data || result;
      return null;
    }
  });
}

// ===== 失效 =====

function invalidatePlayerFull(playerTag) {
  cache.remove(keys.playerFull(playerTag));
}

function invalidateClanFull(clanTag) {
  cache.remove(keys.clanFull(clanTag));
  cache.remove(keys.clanMembers(clanTag));
}

function invalidateCurrentWar(clanTag) {
  cache.remove(keys.currentWar(clanTag));
}

function invalidateLeagueGroup(clanTag) {
  cache.remove(keys.leagueGroup(clanTag));
}

module.exports = {
  getPlayerFull: getPlayerFull,
  getPlayerBattleLog: getPlayerBattleLog,
  getPlayerLeagueHistory: getPlayerLeagueHistory,
  getClanFull: getClanFull,
  getClanMembers: getClanMembers,
  getCurrentWar: getCurrentWar,
  getWarLog: getWarLog,
  getCapitalRaid: getCapitalRaid,
  getLeagueGroup: getLeagueGroup,
  getLeagueWar: getLeagueWar,
  getLabels: getLabels,
  getLocations: getLocations,
  getGoldPass: getGoldPass,

  invalidatePlayerFull: invalidatePlayerFull,
  invalidateClanFull: invalidateClanFull,
  invalidateCurrentWar: invalidateCurrentWar,
  invalidateLeagueGroup: invalidateLeagueGroup
};
