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
    battleType: item.battleType || item.type || item.direction || '',
    battleTypeText: translateBattleType(item.battleType || item.type),
    attack: item.attack !== undefined ? !!item.attack : (item.type === 'attack' || item.battleType === 'attack' || item.direction === 'attack' || item.direction === 'offense'),
    directionText: (item.attack !== undefined ? !!item.attack : (item.type === 'attack' || item.battleType === 'attack' || item.direction === 'attack' || item.direction === 'offense')) ? '进攻' : '防守',
    directionClass: (item.attack !== undefined ? !!item.attack : (item.type === 'attack' || item.battleType === 'attack' || item.direction === 'attack' || item.direction === 'offense')) ? 'attack' : 'defense',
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
    loading: true, error: null, playerTag: '',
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

  _requestTag: '',

  onLoad(options) {
    var tag = normalizeTag(options && (options.tag || options.playerTag));

    if (tag) {
      this._requestTag = tag;
      this.setData({ playerTag: tag });
      this.loadData({ tag: tag, forceRefresh: false });
      return;
    }

    this.resolveDefaultPlayerAndLoad();
  },

  resolveDefaultPlayerAndLoad() {
    if (this._requestTag) {
      return this.loadData({ tag: this._requestTag, forceRefresh: false });
    }

    this.setData({ loading: true, error: '' });
    var self = this;
    var bindingDomain = require('../../../utils/cache/domains/binding');

    bindingDomain.getPlayers({ preferCache: true, backgroundRefresh: true }).then(function(res) {
      var players = res.data || [];
      var defaultPlayer = players.find(function(p) { return p.isDefault; }) || players[0];

      if (!defaultPlayer || !defaultPlayer.tag) {
        self.setData({ loading: false, error: '请先绑定游戏账号' });
        return;
      }

      var defaultTag = normalizeTag(defaultPlayer.tag);
      self._requestTag = defaultTag;
      self.setData({ playerTag: defaultTag });
      self.loadData({ tag: defaultTag, forceRefresh: false });
    }).catch(function(err) {
      self.setData({ loading: false, error: err.message || '读取绑定账号失败' });
    });
  },

  onRetry() { this.loadData({ tag: this._requestTag || this.data.playerTag, forceRefresh: true }); },

  onShareAppMessage() {
    return { title: 'COC万能助手 - 排位赛详情', path: '/pages/index/index' };
  },

  onPullDownRefresh() {
    this.loadData({ tag: this._requestTag || this.data.playerTag, forceRefresh: true }).finally(function() {
      wx.stopPullDownRefresh();
    });
  },

  loadData(options = {}) {
    var self = this;
    var requestTag = normalizeTag(options.tag || this.data.playerTag || this._requestTag);

    if (!requestTag) {
      this.resolveDefaultPlayerAndLoad();
      return Promise.resolve();
    }

    // 锁定本次请求的 tag
    this._requestTag = requestTag;

    this.setData({ loading: true, error: '', playerTag: requestTag });

    return Promise.allSettled([
      this.loadPlayer(requestTag, { forceRefresh: !!options.forceRefresh }),
      this.loadBattleLog(requestTag, { forceRefresh: !!options.forceRefresh }),
      this.loadLeagueHistory(requestTag, { forceRefresh: !!options.forceRefresh })
    ]).then(function(results) {
      // 如果请求期间 tag 已变，丢弃旧结果
      if (self._requestTag !== requestTag) return;

      var playerResult = results[0];
      var hasAnySuccess = results.some(function(r) { return r.status === 'fulfilled'; });

      var update = { loading: false, playerTag: requestTag };

      if (!hasAnySuccess) {
        update.error = '战绩数据读取失败，请稍后重试';
      } else if (playerResult.status === 'rejected') {
        update.error = '玩家数据获取失败，请稍后重试';
      }

      self.setData(update);
    }).catch(function(err) {
      if (self._requestTag !== requestTag) return;
      self.setData({ loading: false, error: err.message || '读取失败' });
    });
  },

  loadPlayer(playerTag, options = {}) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    var forceRefresh = !!options.forceRefresh;

    return cocDomain.getPlayerFull(requestTag, {
      preferCache: !forceRefresh,
      forceRefresh: forceRefresh,
      staleOnError: true
    }).then(function(res) {
      var result = res.data || {};
      var player = result.data || result.player || result;
      if (!player || !player.tag) {
        console.warn('[leaguerecord] player empty. res:', res);
        throw new Error('玩家数据为空');
      }

      var returnedTag = normalizeTag(player.tag || requestTag);

      // 校验返回的 tag 是否匹配请求的 tag
      if (returnedTag && returnedTag !== requestTag) {
        throw new Error('玩家缓存账号不匹配');
      }

      // 请求期间 tag 已变，丢弃
      if (self._requestTag !== requestTag) return player;

      var processed = self.normalizePlayerData(player);
      self.setData({
        player: player,
        playerProcessed: processed,
        playerTag: requestTag,
        playerName: player.name || '未知',
        trophies: player.trophies || 0,
        bestTrophies: player.bestTrophies || 0,
        leagueName: player.league && player.league.name || '未排名',
        leagueIcon: player.league && player.league.iconUrls && (player.league.iconUrls.small || player.league.iconUrls.tiny) || ''
      });

      return player;
    }).catch(function(err) {
      throw err;
    });
  },

  loadBattleLog(playerTag, options = {}) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    var forceRefresh = !!options.forceRefresh;
    this.setData({ battleLoading: true, battleLogs: [], rankedLogs: [], filteredLogs: [] });

    return new Promise(function(resolve, reject) {
      wx.cloud.callFunction({
        name: 'rankService',
        data: { action: 'syncRankLogs', playerTag: requestTag, forceRefresh: forceRefresh },
        success: function(res) {
          var result = res.result || {};

          var items = result.logs || result.data;
          if (items && !Array.isArray(items)) {
            items = items.logs || items.data || items.items;
          }
          if (!Array.isArray(items)) items = [];

          // 只保留和当前 requestTag 相关的日志
          items = items.filter(function(item) {
            var p = normalizeTag(item.playerTag || item.tag || '');
            var attacker = normalizeTag(item.attackerTag || item.attackTag || '');
            var defender = normalizeTag(item.defenderTag || item.defenseTag || '');
            var opponent = normalizeTag(item.opponentTag || '');
            if (!p && !attacker && !defender && !opponent) return true;
            return p === requestTag || attacker === requestTag || defender === requestTag || opponent === requestTag;
          });

          var currentPlayerLeagueIcon = self.data.playerProcessed
            ? (self.data.playerProcessed.leagueTierIconUrl || self.data.playerProcessed.leagueIconUrl)
            : '';

          var logs = items.map(function(item, index) {
            var normalized = normalizeBattleLogItem(item, index);
            normalized.opponentLeagueIcon = currentPlayerLeagueIcon;
            return normalized;
          });

          var attackLogs = [];
          var defenseLogs = [];
          logs.forEach(function(item) {
            var type = String(item.battleType || item.direction || '').toLowerCase();
            if (type === 'attack' || type === 'offense' || item.attack === true) {
              attackLogs.push(item);
            } else if (type === 'defense' || item.attack === false) {
              defenseLogs.push(item);
            }
          });

          var rankedLogs = logs.filter(function(item) {
            return item.battleType === 'ranked' || item.battleType === 'attack' || item.battleType === 'defense' || item.attack !== undefined;
          }).reverse();
          var battleSummary = computeBattleSummary(rankedLogs);

          // 请求期间 tag 已变，丢弃
          if (self._requestTag !== requestTag) { resolve(); return; }

          self.setData({
            battleLogs: logs, attackLogs: attackLogs, defenseLogs: defenseLogs,
            rankedLogs: rankedLogs,
            filteredLogs: self.applyDirectionFilter(rankedLogs, self.data.directionFilter),
            battleSummary: battleSummary, battleLoading: false, battleError: ''
          });
          resolve();
        },
        fail: function(err) {
          if (self._requestTag === requestTag) {
            self.setData({ battleLoading: false, battleError: '网络请求失败，无法读取近期战报' });
          }
          reject(err);
        }
      });
    });
  },

  loadLeagueHistory(playerTag, options = {}) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    var forceRefresh = !!options.forceRefresh;
    this.setData({ historyLoading: true });

    return new Promise(function(resolve, reject) {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: { action: 'getPlayerLeagueHistory', playerTag: requestTag, forceRefresh: forceRefresh },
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

          if (self._requestTag !== requestTag) { resolve(); return; }

          self.setData({
            leagueHistory: history, historySummary: historySummary,
            historyLoading: false, historyError: ''
          });
          resolve();
        },
        fail: function(err) {
          if (self._requestTag === requestTag) {
            self.setData({ historyLoading: false, historyError: '网络请求失败，无法读取赛季历史' });
          }
          reject(err);
        }
      });
    });
  },

  normalizePlayerData(player) {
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

  switchTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.key });
  },

  loadRankBattleOverview(e) {
    var forceRefresh = false;
    if (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.force === 'true') {
      forceRefresh = true;
    }
    this.loadRankBattleOverviewAsync(forceRefresh);
  },

  loadRankBattleOverviewAsync(forceRefresh) {
    var self = this;
    var requestTag = this._requestTag || this.data.playerTag;
    return new Promise(function(resolve) {
      if (self.data.rankBattleLoading) { resolve(); return; }
      self.setData({ rankBattleLoading: true });
      if (forceRefresh) wx.showLoading({ title: '刷新战况...' });

      wx.cloud.callFunction({
        name: 'leagueBattleService',
        data: { action: 'getPlayerRankBattleOverview', playerTag: requestTag, forceRefresh: forceRefresh },
        success: function(res) {
          if (forceRefresh) wx.hideLoading();
          if (self._requestTag !== requestTag) { resolve(); return; }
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

  applyDirectionFilter(logs, filter) {
    var list = Array.isArray(logs) ? logs : [];
    if (filter === 'attack') return list.filter(function(log) { return log.attack; });
    if (filter === 'defense') return list.filter(function(log) { return !log.attack; });
    return list.slice();
  },

  filterDirection(e) {
    var filter = e.currentTarget.dataset.filter;
    this.setData({
      directionFilter: filter,
      filteredLogs: this.applyDirectionFilter(this.data.rankedLogs, filter)
    });
  },

  goOpponentDetail(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(tag) });
  },

  copyArmyCode(e) {
    var code = e.currentTarget.dataset.code;
    if (!code) { wx.showToast({ title: '无配兵代码', icon: 'none' }); return; }
    var link = 'https://link.clashofclans.com/cn?action=CopyArmy&army=' + code;
    wx.setClipboardData({ data: link, success: function() { wx.showToast({ title: '配兵链接已复制', icon: 'success' }); } });
  },

  copyTag(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({ data: tag, success: function() { wx.showToast({ title: '已复制标签', icon: 'success' }); } });
    }
  },

  formatNumber: formatNumber
});
