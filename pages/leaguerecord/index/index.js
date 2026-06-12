var cocDomain = require('../../../utils/cache/domains/coc');
var formatNumber = require('../../../utils/cocI18n').formatNumber;
var translateBattleType = require('../../../utils/cocI18n').translateBattleType;
var translateResourceName = require('../../../utils/cocI18n').translateResourceName;
var formatLeagueSeason = require('../../../utils/cocI18n').formatLeagueSeason;
var translateLeagueTierId = require('../../../utils/cocI18n').translateLeagueTierId;
var translateLeagueName = require('../../../utils/cocI18n').translateLeagueName;
var translateLeagueTierName = require('../../../utils/cocI18n').translateLeagueTierName;
var parseArmyShareCode = require('../../../utils/cocArmy').parseArmyShareCode;
var iconService = require('../../../utils/cocIconService');

function normalizeTag(tag) {
  if (!tag) return '';
  var t = decodeURIComponent(String(tag)).trim();
  if (!t) return '';
  return t.indexOf('#') === 0 ? t : '#' + t;
}

function getResourceAmount(list, name) {
  if (!Array.isArray(list)) return 0;
  var item = list.find(function(r) { return r.name === name; });
  return item ? (Number(item.amount) || 0) : 0;
}

function clampStars(value) {
  var n = Number(value || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, Math.floor(n)));
}

function makeStarsArray(stars) {
  return [0, 1, 2].map(function(i) {
    return { index: i, filled: i < stars, text: i < stars ? '★' : '☆' };
  });
}

function normalizeBattleLogItem(item, index) {
  var stars = clampStars(item.stars);
  var destruction = Number(item.destructionPercentage || 0);
  var safeDestruction = Number.isFinite(destruction) ? destruction : 0;
  var gold = getResourceAmount(item.lootedResources, 'Gold');
  var elixir = getResourceAmount(item.lootedResources, 'Elixir');
  var darkElixir = getResourceAmount(item.lootedResources, 'DarkElixir');

  return {
    id: index,
    battleType: item.battleType || '',
    battleTypeText: translateBattleType(item.battleType),
    attack: !!item.attack,
    directionText: item.attack ? '进攻' : '防守',
    directionClass: item.attack ? 'attack' : 'defense',
    armyShareCode: item.armyShareCode || '',
    armyDetails: (function() {
      var details = parseArmyShareCode(item.armyShareCode || '');
      var makeCols = function(items) {
        var cols = [];
        for (var i = 0; i < items.length; i += 2) {
          cols.push({ top: items[i], bottom: items[i + 1] || null });
        }
        return cols;
      };
      details.heroCols = makeCols(details.heroes);
      details.troopCols = makeCols(details.troops);
      details.spellCols = makeCols(details.spells);
      details.ccCols = makeCols([].concat(details.clanCastleTroops, details.clanCastleSpells));
      return details;
    })(),
    opponentPlayerTag: item.opponentPlayerTag || '',
    stars: stars,
    starsArray: makeStarsArray(stars),
    starText: '★'.repeat(stars) + '☆'.repeat(3 - stars),
    destructionPercentage: safeDestruction,
    destructionText: safeDestruction.toFixed(1),
    gold: gold,
    elixir: elixir,
    darkElixir: darkElixir,
    goldText: formatNumber(gold),
    elixirText: formatNumber(elixir),
    darkElixirText: formatNumber(darkElixir),
    availableGold: getResourceAmount(item.availableLoot, 'Gold'),
    availableElixir: getResourceAmount(item.availableLoot, 'Elixir'),
    availableDarkElixir: getResourceAmount(item.availableLoot, 'DarkElixir'),
    opponentName: item.opponentName || '未知玩家',
    opponentClanName: item.opponentClanName || '未知部落',
    opponentClanIcon: item.opponentClanIcon || ''
  };
}

function normalizeLeagueHistoryItem(item) {
  return {
    leagueSeasonId: item.leagueSeasonId,
    seasonText: formatLeagueSeason(item.leagueSeasonId),
    leagueTrophies: Number(item.leagueTrophies) || 0,
    leagueTierId: item.leagueTierId,
    leagueTierName: translateLeagueTierId(item.leagueTierId),
    placement: Number(item.placement) || 0,
    attackWins: Number(item.attackWins) || 0,
    attackLosses: Number(item.attackLosses) || 0,
    attackStars: Number(item.attackStars) || 0,
    defenseWins: Number(item.defenseWins) || 0,
    defenseLosses: Number(item.defenseLosses) || 0,
    defenseStars: Number(item.defenseStars) || 0,
    maxBattles: Number(item.maxBattles) || 0
  };
}

function computeBattleSummary(rankedLogs) {
  if (!rankedLogs.length) return null;
  var attackCount = 0, defenseCount = 0, attackStars = 0, defenseStars = 0;
  var totalDestruction = 0, totalGold = 0, totalElixir = 0, totalDarkElixir = 0;

  rankedLogs.forEach(function(log) {
    if (log.attack) { attackCount++; attackStars += log.stars; }
    else { defenseCount++; defenseStars += log.stars; }
    totalDestruction += log.destructionPercentage;
    totalGold += log.gold;
    totalElixir += log.elixir;
    totalDarkElixir += log.darkElixir;
  });

  var avgDestruction = rankedLogs.length > 0 ? (totalDestruction / rankedLogs.length).toFixed(1) : '0.0';
  return {
    rankedCount: rankedLogs.length, attackCount: attackCount, defenseCount: defenseCount,
    attackStars: attackStars, defenseStars: defenseStars,
    avgDestruction: avgDestruction, avgDestructionText: avgDestruction,
    totalGold: totalGold, totalElixir: totalElixir, totalDarkElixir: totalDarkElixir,
    totalGoldText: formatNumber(totalGold), totalElixirText: formatNumber(totalElixir),
    totalDarkElixirText: formatNumber(totalDarkElixir)
  };
}

function computeHistorySummary(history) {
  if (!history.length) return null;
  var bestPlacement = Infinity, maxTrophies = 0;
  var totalAttackWins = 0, totalDefenseLosses = 0, totalDefenseStars = 0;

  history.forEach(function(h) {
    if (h.placement > 0 && h.placement < bestPlacement) bestPlacement = h.placement;
    if (h.leagueTrophies > maxTrophies) maxTrophies = h.leagueTrophies;
    totalAttackWins += h.attackWins;
    totalDefenseLosses += h.defenseLosses;
    totalDefenseStars += h.defenseStars;
  });

  return {
    seasonCount: history.length,
    bestPlacement: bestPlacement === Infinity ? 0 : bestPlacement,
    bestPlacementText: bestPlacement === Infinity ? '-' : String(bestPlacement),
    maxTrophies: maxTrophies,
    maxTrophiesText: formatNumber(maxTrophies),
    totalAttackWins: totalAttackWins,
    totalAttackWinsText: formatNumber(totalAttackWins),
    totalDefenseLosses: totalDefenseLosses,
    totalDefenseLossesText: formatNumber(totalDefenseLosses),
    totalDefenseStars: totalDefenseStars,
    totalDefenseStarsText: formatNumber(totalDefenseStars)
  };
}

Page({
  data: {
    loading: true, error: null, playerTag: '', bindingStatus: null,
    player: null, playerProcessed: null,
    activeTab: 'battlelog',
    tabs: [
      { key: 'battlelog', name: '近期战报' },
      { key: 'history', name: '赛季历史' },
      { key: 'verify', name: '账号验证' }
    ],
    battleLogs: [], rankedLogs: [], filteredLogs: [], battleSummary: null,
    rankBattleOverview: null, rankBattleLoading: false,
    directionFilter: 'attack', battleLoading: false, battleError: '',
    leagueHistory: [], historySummary: null, historyLoading: false, historyError: '',
    tokenInput: '', verifyResult: null, verifying: false
  },

  onLoad(options) {
    var tag = normalizeTag(options && (options.tag || options.playerTag));

    if (tag) {
      this.setData({ playerTag: tag });
      this.loadData({ forceRefresh: false });
      return;
    }

    this.resolveDefaultPlayerAndLoad();
  },

  resolveDefaultPlayerAndLoad: function() {
    this.setData({ loading: true, error: '' });

    var bindingDomain = require('../../../utils/cache/domains/binding');

    bindingDomain.getPlayers({
      preferCache: true,
      backgroundRefresh: true
    }).then(res => {
      var players = res.data || [];
      var defaultPlayer = players.find(p => p.isDefault) || players[0];

      if (!defaultPlayer || !defaultPlayer.tag) {
        this.setData({
          loading: false,
          error: '请先绑定游戏账号'
        });
        return;
      }

      this.setData({
        playerTag: defaultPlayer.tag
      });

      this.loadData({ forceRefresh: false });
    }).catch(err => {
      this.setData({
        loading: false,
        error: err.message || '读取绑定账号失败'
      });
    });
  },

  onRetry: function() { this.loadData({ forceRefresh: false }); },

  onShareAppMessage: function() {
    return { title: 'COC万能助手 - 排位赛详情', path: '/pages/index/index' };
  },

  onPullDownRefresh: function() {
    this.loadData({ forceRefresh: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  loadData: function(options = {}) {
    var self = this;
    var forceRefresh = !!options.forceRefresh;
    var playerTag = this.data.playerTag;

    if (!playerTag) {
      this.resolveDefaultPlayerAndLoad();
      return Promise.resolve();
    }

    this.setData({ loading: true, error: '' });

    return Promise.allSettled([
      this.loadPlayer({ forceRefresh: forceRefresh }),
      this.loadBattleLog({ forceRefresh: forceRefresh }),
      this.loadLeagueHistory({ forceRefresh: forceRefresh })
    ]).then(function(results) {
      var playerResult = results[0];
      var hasAnySuccess = results.some(function(r) { return r.status === 'fulfilled'; });

      var update = { loading: false };

      if (!hasAnySuccess) {
        update.error = '战绩数据读取失败，请稍后重试';
      }

      // player 失败时用 playerTag 兜底，确保页面不空白
      if (playerResult.status === 'rejected' && !self.data.player) {
        update.player = {
          tag: playerTag,
          name: playerTag,
          trophies: 0,
          bestTrophies: 0
        };
        update.playerProcessed = {
          tag: playerTag,
          name: playerTag,
          trophies: 0,
          trophiesText: '0',
          bestTrophies: 0,
          bestTrophiesText: '0',
          leagueNameText: '未排名',
          leagueTierNameText: '',
          leagueIconUrl: '',
          leagueTierIconUrl: ''
        };
        update.playerName = playerTag;
        update.leagueName = '未排名';
      }

      self.setData(update);
    }).catch(function(err) {
      self.setData({
        loading: false,
        error: err.message || '读取失败'
      });
    });
  },

  loadPlayer: function(options = {}) {
    var self = this;
    var tag = this.data.playerTag;
    var forceRefresh = !!options.forceRefresh;
    return cocDomain.getPlayerFull(tag, {
      preferCache: !forceRefresh,
      forceRefresh: forceRefresh,
      staleOnError: true
    }).then(function(res) {
      var player = res.data || res.player || res;
      if (!player || !player.tag) throw new Error('玩家数据为空');

      var processed = self.normalizePlayerData(player);
      self.setData({
        player: player,
        playerProcessed: processed,
        playerName: player.name || '未知',
        trophies: player.trophies || 0,
        bestTrophies: player.bestTrophies || 0,
        leagueName: player.league && player.league.name || '未排名',
        leagueIcon: player.league && player.league.iconUrls && (player.league.iconUrls.small || player.league.iconUrls.tiny) || ''
      });
      return player;
    }).catch(function(err) {
      // 不让页面空白，用 playerTag 兜底
      if (!self.data.player) {
        var fallback = { tag: tag, name: tag, trophies: 0, bestTrophies: 0 };
        self.setData({
          player: fallback,
          playerProcessed: self.normalizePlayerData(fallback),
          playerName: tag,
          trophies: 0,
          bestTrophies: 0,
          leagueName: '未排名'
        });
      }
      throw err;
    });
  },

  loadBattleLog: function(options = {}) {
    var self = this;
    var playerTag = this.data.playerTag;
    var forceRefresh = !!options.forceRefresh;
    this.setData({ battleLoading: true, battleLogs: [], rankedLogs: [], filteredLogs: [] });

    return new Promise(function(resolve, reject) {
      wx.cloud.callFunction({
        name: 'rankService',
        data: {
          action: 'syncRankLogs',
          playerTag: playerTag,
          forceRefresh: forceRefresh
        },
        success: function(res) {
          var result = res.result || {};

          var items = result.logs || result.data;
          if (items && !Array.isArray(items)) {
            items = items.logs || items.data || items.items;
          }
          if (!Array.isArray(items)) items = [];
          
          var currentPlayerLeagueIcon = self.data.playerProcessed
            ? (self.data.playerProcessed.leagueTierIconUrl || self.data.playerProcessed.leagueIconUrl)
            : '';

          var logs = items.map(function(item, index) {
            var normalized = normalizeBattleLogItem(item, index);
            normalized.opponentLeagueIcon = currentPlayerLeagueIcon;
            return normalized;
          });

          var rankedLogs = logs.filter(function(item) { return item.battleType === 'ranked' || item.type === 'ranked' || item.battleType === 'attack' || item.battleType === 'defense' || item.attack !== undefined; }).reverse();
          var battleSummary = computeBattleSummary(rankedLogs);

          self.setData({
            battleLogs: logs, rankedLogs: rankedLogs,
            filteredLogs: self.applyDirectionFilter(rankedLogs, self.data.directionFilter),
            battleSummary: battleSummary, battleLoading: false, battleError: ''
          });
          resolve();
        },
        fail: function(err) {
          self.setData({ battleLoading: false, battleError: '网络请求失败，无法读取近期战报' });
          reject(err);
        }
      });
    });
  },

  loadLeagueHistory: function(options = {}) {
    var self = this;
    var playerTag = this.data.playerTag;
    var forceRefresh = !!options.forceRefresh;
    this.setData({ historyLoading: true });

    return new Promise(function(resolve, reject) {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: {
          action: 'getPlayerLeagueHistory',
          playerTag: playerTag,
          forceRefresh: forceRefresh
        },
        success: function(res) {
          var result = res.result || {};
          var items = result.data || result.history || result.items;
          if (items && !Array.isArray(items)) {
            items = items.data || items.history || items.items;
          }
          if (!Array.isArray(items)) items = [];
          var history = items.map(normalizeLeagueHistoryItem)
            .sort(function(a, b) { return Number(b.leagueSeasonId || 0) - Number(a.leagueSeasonId || 0); });
          var historySummary = computeHistorySummary(history);

          self.setData({
            leagueHistory: history, historySummary: historySummary,
            historyLoading: false, historyError: ''
          });
          resolve();
        },
        fail: function(err) {
          self.setData({ historyLoading: false, historyError: '网络请求失败，无法读取赛季历史' });
          reject(err);
        }
      });
    });
  },

  normalizePlayerData: function(player) {
    if (!player) return null;
    var leagueTier = player.leagueTier || {};
    var league = player.league || {};
    return Object.assign({}, player, {
      name: player.name || '未知',
      tag: player.tag || '',
      trophies: Number(player.trophies) || 0,
      trophiesText: formatNumber(player.trophies || 0),
      bestTrophies: Number(player.bestTrophies) || 0,
      bestTrophiesText: formatNumber(player.bestTrophies || 0),
      leagueNameText: translateLeagueName(league.name),
      leagueTierNameText: (leagueTier && leagueTier.id) ? translateLeagueTierId(leagueTier.id) : translateLeagueTierName(leagueTier.name),
      leagueIconUrl: iconService.getLeagueTierIcon(player),
      leagueTierIconUrl: iconService.getLeagueTierIcon(player)
    });
  },

  switchTab: function(e) {
    this.setData({ activeTab: e.currentTarget.dataset.key });
  },

  loadRankBattleOverview: function(e) {
    var forceRefresh = false;
    if (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.force === 'true') {
      forceRefresh = true;
    }
    this.loadRankBattleOverviewAsync(forceRefresh);
  },

  loadRankBattleOverviewAsync: function(forceRefresh) {
    var self = this;
    return new Promise(function(resolve) {
      if (self.data.rankBattleLoading) { resolve(); return; }
      self.setData({ rankBattleLoading: true });
      if (forceRefresh) wx.showLoading({ title: '刷新战况...' });

      wx.cloud.callFunction({
        name: 'leagueBattleService',
        data: { action: 'getPlayerRankBattleOverview', playerTag: self.data.playerTag, forceRefresh: forceRefresh },
        success: function(res) {
          if (forceRefresh) wx.hideLoading();
          if (res.result && res.result.ok && res.result.data) {
            self.setData({ rankBattleOverview: res.result.data });
            if (forceRefresh) wx.showToast({ title: '刷新成功', icon: 'success' });
          } else {
            if (forceRefresh) wx.showToast({ title: '刷新失败', icon: 'none' });
          }
          resolve();
        },
        fail: function() {
          if (forceRefresh) { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
          resolve();
        },
        complete: function() { self.setData({ rankBattleLoading: false }); }
      });
    });
  },

  applyDirectionFilter: function(logs, filter) {
    var list = Array.isArray(logs) ? logs : [];
    if (filter === 'attack') return list.filter(function(log) { return log.attack; });
    if (filter === 'defense') return list.filter(function(log) { return !log.attack; });
    return list.slice();
  },

  filterDirection: function(e) {
    var filter = e.currentTarget.dataset.filter;
    this.setData({
      directionFilter: filter,
      filteredLogs: this.applyDirectionFilter(this.data.rankedLogs, filter)
    });
  },

  goOpponentDetail: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(tag) });
  },

  copyArmyCode: function(e) {
    var code = e.currentTarget.dataset.code;
    if (!code) { wx.showToast({ title: '无配兵代码', icon: 'none' }); return; }
    var link = 'https://link.clashofclans.com/cn?action=CopyArmy&army=' + code;
    wx.setClipboardData({ data: link, success: function() { wx.showToast({ title: '配兵链接已复制', icon: 'success' }); } });
  },

  copyTag: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({ data: tag, success: function() { wx.showToast({ title: '已复制标签', icon: 'success' }); } });
    }
  },

  formatNumber: formatNumber
});
