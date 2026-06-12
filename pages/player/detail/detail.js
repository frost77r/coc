// ===== 工具函数 =====
var cocDomain = require('../../../utils/cache/domains/coc');
var warStatus = require('../../../utils/warStatus');
var {
  formatRole, formatWarPreference, formatVillage, translateItemName,
  translateLeagueName, translateLeagueTierName, translateLeagueTierId, translateBuilderBaseLeagueName,
  translateAchievementName, formatNumber
} = require('../../../utils/cocI18n');
var iconService = require('../../../utils/cocIconService');

function isMaxed(item) {
  return item.level >= item.maxLevel;
}

function getProgress(value, target) {
  if (!target || target <= 0) return 0;
  return Math.min(Math.round((value / target) * 100), 100);
}

function getClanBadgeUrl(clan) {
  if (!clan || !clan.badgeUrls) return '';
  return clan.badgeUrls.medium || clan.badgeUrls.small || clan.badgeUrls.large || '';
}

// 头像图标：优先 leagueTier，其次 league
function getPlayerAvatarIcon(player) {
  return iconService.getLeagueTierIcon(player);
}

// 普通联赛图标
function getLeagueIcon(player) {
  return iconService.getLeagueTierIcon(player);
}

// 赛季段位图标
function getLeagueTierIcon(player) {
  return iconService.getLeagueTierIcon(player);
}

// 传奇杯最佳奖杯：按优先级取多个来源
function getOldLeagueIcon(player) {
  if (!player || !player.league || !player.league.iconUrls) return '';
  return player.league.iconUrls.small || player.league.iconUrls.medium || player.league.iconUrls.tiny || '';
}

function getLegendBestTrophies(player) {
  if (!player || !player.legendStatistics) return 0;
  var ls = player.legendStatistics;
  var candidates = [
    ls.bestSeason && ls.bestSeason.trophies,
    ls.previousSeason && ls.previousSeason.trophies,
    ls.currentSeason && ls.currentSeason.trophies,
    ls.legendTrophies,
    ls.bestTrophies
  ];
  for (var i = 0; i < candidates.length; i++) {
    var n = Number(candidates[i] || 0);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function normalizePlayerData(player) {
  if (!player) return null;

  // 英雄总级 (home village)
  var homeHeroes = (player.heroes || []).filter(function(h) { return h.village === 'home' || !h.village; });
  var heroTotalLevel = homeHeroes.reduce(function(sum, h) { return sum + (h.level || 0); }, 0);
  var heroMaxLevel = homeHeroes.reduce(function(sum, h) { return sum + (h.maxLevel || 0); }, 0);
  var heroTotalCount = homeHeroes.length;

  // 兵种统计
  var homeTroops = (player.troops || []).filter(function(t) { return t.village === 'home' || !t.village; });
  var troopMaxCount = homeTroops.filter(isMaxed).length;
  var troopTotalCount = homeTroops.length;

  // 法术统计
  var homeSpells = (player.spells || []).filter(function(s) { return s.village === 'home' || !s.village; });
  var spellMaxCount = homeSpells.filter(isMaxed).length;
  var spellTotalCount = homeSpells.length;

  // 按 village 分组
  var heroesByVillage = { home: [], builderBase: [] };
  (player.heroes || []).forEach(function(h) {
    var key = h.village === 'builderBase' ? 'builderBase' : 'home';
    heroesByVillage[key].push({
      ...h,
      nameText: translateItemName(h.name),
      villageText: formatVillage(h.village || 'home'),
      isMaxed: isMaxed(h),
      gap: (h.maxLevel || 0) - (h.level || 0)
    });
  });

  var troopsByVillage = { home: [], builderBase: [] };
  (player.troops || []).forEach(function(t) {
    var key = t.village === 'builderBase' ? 'builderBase' : 'home';
    troopsByVillage[key].push({
      ...t,
      nameText: translateItemName(t.name),
      villageText: formatVillage(t.village || 'home'),
      isMaxed: isMaxed(t),
      gap: (t.maxLevel || 0) - (t.level || 0)
    });
  });

  var spellsByVillage = { home: [], builderBase: [] };
  (player.spells || []).forEach(function(s) {
    var key = s.village === 'builderBase' ? 'builderBase' : 'home';
    spellsByVillage[key].push({
      ...s,
      nameText: translateItemName(s.name),
      villageText: formatVillage(s.village || 'home'),
      isMaxed: isMaxed(s),
      gap: (s.maxLevel || 0) - (s.level || 0)
    });
  });

  // 装备
  var equipmentList = [];
  (player.heroes || []).forEach(function(h) {
    if (h.equipment && h.equipment.length > 0) {
      h.equipment.forEach(function(eq) {
        equipmentList.push({
          ...eq,
          village: h.village || 'home',
          villageText: formatVillage(h.village || 'home'),
          heroName: h.name,
          heroNameText: translateItemName(h.name),
          nameText: translateItemName(eq.name),
          isMaxed: isMaxed(eq),
          gap: (eq.maxLevel || 0) - (eq.level || 0)
        });
      });
    }
  });

  // 排名（API 不返回排名，显示"暂无"）
  var rankText = player.rank ? formatNumber(player.rank) : '暂无';

  // 历史最高双值：bestLegendTrophies / bestTrophies
  var historyBestTrophiesText = '';
  var bestLegend = getLegendBestTrophies(player);
  var bestTrophies = Number(player.bestTrophies || 0);
  var oldLeagueIconUrl = getOldLeagueIcon(player);
  if (bestLegend > 0 && bestTrophies > 0) {
    historyBestTrophiesText = formatNumber(bestLegend) + '/' + formatNumber(bestTrophies);
  } else if (bestLegend > 0) {
    historyBestTrophiesText = formatNumber(bestLegend);
  } else if (bestTrophies > 0) {
    historyBestTrophiesText = formatNumber(bestTrophies);
  }

  return {
    ...player,
    heroTotalLevel,
    heroMaxLevel,
    heroTotalCount,
    troopMaxCount,
    troopTotalCount,
    spellMaxCount,
    spellTotalCount,
    heroesByVillage,
    troopsByVillage,
    spellsByVillage,

    equipmentList,
    // 头像：优先赛季段位图标
    avatarIconUrl: getPlayerAvatarIcon(player),
    clanBadgeUrl: getClanBadgeUrl(player.clan),
    // 普通联赛图标（用于 chip）
    leagueIconUrl: getLeagueIcon(player),
    leagueTierIconUrl: getLeagueTierIcon(player),
    oldLeagueIconUrl,
    // 赛季段位图标（用于 chip 和头像区）
    levelBgIconUrl: iconService.getStaticIcon('lv-bg'),
    battleIconUrl: iconService.getStaticIcon('battle'),
    clanWarIconUrl: iconService.getStaticIcon('clan-war'),
    clanCwlIconUrl: iconService.getStaticIcon('clan-cwl'),
    // 联赛名中文
    leagueNameText: translateLeagueName(player.league && player.league.name),
    leagueTierNameText: (player.leagueTier && player.leagueTier.id) ? translateLeagueTierId(player.leagueTier.id) : translateLeagueTierName(player.leagueTier && player.leagueTier.name),
    builderBaseLeagueNameText: translateBuilderBaseLeagueName(player.builderBaseLeague && player.builderBaseLeague.name),
    roleText: formatRole(player.role),
    warPreferenceText: formatWarPreference(player.warPreference),
    warPreferenceClass: player.warPreference === 'in' ? 'war-in' : 'war-out',
    // 数字格式化
    hasLegendData: !!player.legendStatistics,
    trophiesText: formatNumber(player.trophies),
    bestLegendTrophiesText: formatNumber(bestLegend),
    bestTrophiesText: formatNumber(player.bestTrophies),
    historyBestTrophiesText,
    bestTrophiesPairText: historyBestTrophiesText,
    warStarsText: formatNumber(player.warStars),
    donationsText: formatNumber(player.donations),
    donationsReceivedText: formatNumber(player.donationsReceived),
    clanCapitalContributionsText: formatNumber(player.clanCapitalContributions),
    attackWinsText: formatNumber(player.attackWins),
    defenseWinsText: formatNumber(player.defenseWins),
    rankText,
    // 大本营图标
    townHallIconUrl: iconService.getTownHallIcon(player.townHallLevel),
    // 夜世界建筑大厅图标
    builderHallIconUrl: player.builderHallLevel ? iconService.getIconByType('building', 'bh' + player.builderHallLevel) : null
  };
}

// ===== 页面 =====

Page({
  data: {
    loading: true,
    error: null,
    playerFull: null,
    playerProcessed: null,
    collapseHeroes: false,
    collapseEquipment: true,
    collapseTroops: true,
    collapseSpells: true,
    collapseLabels: true,
    collapsePlayerHouse: true,
    collapseBuilderBase: true,
    showIncompleteOnly: false,
    clanWarStatus: 'none',
    targetTag: ''
  },

  onLoad: function(options) {
    if (iconService.onManifestUpdated) {
      this.offIconManifestUpdated = iconService.onManifestUpdated(() => {
        if (this.data.playerFull) {
          var processed = normalizePlayerData(this.data.playerFull);
          this.setData({ playerProcessed: processed });
        }
      });
    }

    iconService.initIconManifest({ backgroundRefresh: true }).catch(console.warn);

    var tag = options.tag;
    if (tag) {
      this.setData({ targetTag: decodeURIComponent(tag) });
      this.loadPlayerDetail(decodeURIComponent(tag));
    } else {
      this.setData({ loading: false, error: '未提供玩家标签' });
    }
  },

  onUnload: function() {
    if (this.offIconManifestUpdated) {
      this.offIconManifestUpdated();
      this.offIconManifestUpdated = null;
    }
  },

  onShow: function() {
    // 返回子页面时跳过 loading，直接从缓存刷新
    if (this._loadedOnce && this.data.targetTag) {
      this.loadPlayerDetail(this.data.targetTag, { skipLoading: true });
    }
  },

  onPullDownRefresh: function() {
    if (this.data.targetTag) {
      this.loadPlayerDetail(this.data.targetTag, { forceRefresh: true, preferCache: false });
    } else {
      wx.stopPullDownRefresh();
    }
  },

  loadPlayerDetail: function(tag, opts) {
    var that = this;
    var options = opts || {};
    var skipLoading = !!options.skipLoading;
    var isFirstLoad = !this._loadedOnce;

    if (!skipLoading) {
      this.setData({ loading: true, error: null });
    }

    cocDomain.getPlayerFull(tag, {
      forceRefresh: !!options.forceRefresh,
      preferCache: options.preferCache !== false
    }).then(function(res) {
      var result = res.data || {};
      var player = result.data || result.player || result;
      if (player && player.tag) {
        var processed = normalizePlayerData(player);
        that._loadedOnce = true;
        that.setData({
          loading: false,
          playerFull: player,
          playerProcessed: processed
        });
        that.loadClanWarStatus(player.clan ? player.clan.tag : '');
      } else {
        that.setData({
          loading: false,
          error: (result && result.reason) || '获取玩家信息失败'
        });
      }
      wx.stopPullDownRefresh();
    }).catch(function(err) {
      console.error('loadPlayerDetail fail', err);
      // 如果是跳过 loading 的静默刷新失败，保留已有数据
      if (!skipLoading || isFirstLoad) {
        that.setData({ loading: false, error: '网络请求失败，请重试' });
      }
      wx.stopPullDownRefresh();
    });
  },

  loadClanWarStatus: function(clanTag) {
    var that = this;
    if (!clanTag) {
      this.setData({ clanWarStatus: 'none' });
      return;
    }

    var requestTag = clanTag;
    this._warStatusTag = requestTag;
    warStatus.getClanWarStatus(requestTag).then(function(status) {
      if (that._warStatusTag === requestTag) {
        that.setData({ clanWarStatus: status });
      }
    });
  },

  goHomeworld: function() {
    var tag = this.data.targetTag;
    if (tag) {
      wx.navigateTo({ url: '/pages/homeworld/index/index?playerTag=' + encodeURIComponent(tag) });
    }
  },

  goLeagueRecord: function() {
    var tag = this.data.targetTag;
    if (tag) {
      wx.navigateTo({ url: '/pages/leaguerecord/index/index?tag=' + encodeURIComponent(tag) });
    }
  },

  goBuilderBase: function() {
    var tag = this.data.targetTag;
    if (tag) {
      wx.navigateTo({ url: '/pages/builder/index/index?playerTag=' + encodeURIComponent(tag) });
    }
  },

  goClanDetail: function() {
    if (this.data.playerProcessed && this.data.playerProcessed.clan) {
      var targetTag = this.data.playerProcessed.clan.tag;
      var pages = getCurrentPages();

      if (pages.length >= 2) {
        var prevPage = pages[pages.length - 2];
        if (prevPage.route === 'pages/clan/detail/detail') {
          var prevTag = prevPage.data.clanTag || prevPage.options.tag;
          if (prevTag && decodeURIComponent(prevTag) === targetTag) {
            wx.navigateBack({ delta: 1 });
            return;
          }
        }
      }

      if (pages.length >= 9) {
        wx.redirectTo({
          url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(targetTag)
        });
        return;
      }

      wx.navigateTo({
        url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(targetTag)
      });
    }
  },

  goClanWarStatus: function() {
    var clanTag = this.data.playerProcessed && this.data.playerProcessed.clan && this.data.playerProcessed.clan.tag;
    if (!clanTag) return;
    var status = this.data.clanWarStatus;
    if (status === 'cwl') {
      wx.navigateTo({ url: '/pages/league/stats/stats?tag=' + encodeURIComponent(clanTag) });
    } else if (status === 'war') {
      wx.navigateTo({ url: '/pages/currentwar/index/index?tag=' + encodeURIComponent(clanTag) });
    }
  },

  toggleCollapse: function(e) {
    var key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  toggleIncompleteOnly: function() {
    this.setData({ showIncompleteOnly: !this.data.showIncompleteOnly });
  },

  copyTag: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: function() {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  copyCurrentTag: function() {
    var tag = (this.data.playerProcessed && this.data.playerProcessed.tag) || this.data.targetTag;
    if (!tag) return;
    wx.setClipboardData({
      data: tag,
      success: function() {
        wx.showToast({ title: '已复制', icon: 'success' });
      }
    });
  },

  onRetry: function() {
    if (this.data.targetTag) {
      this.loadPlayerDetail(this.data.targetTag);
    }
  },

  goChiefPage: function() {
    wx.switchTab({
      url: '/pages/index/index'
    });
  },

  onShareAppMessage: function() {
    return {
      title: this.data.playerProcessed ? this.data.playerProcessed.name + ' 的玩家名片' : '玩家名片',
      path: '/pages/player/detail/detail?tag=' + encodeURIComponent(this.data.targetTag)
    };
  }
});
