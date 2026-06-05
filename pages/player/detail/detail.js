// ===== 工具函数 =====
const cache = require('../../../utils/cache');
const {
  formatRole, formatWarPreference, formatVillage, translateItemName,
  translateLeagueName, translateLeagueTierName, translateLeagueTierId, translateBuilderBaseLeagueName,
  translateAchievementName, formatNumber
} = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');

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
  if (player && player.leagueTier && player.leagueTier.iconUrls) {
    return player.leagueTier.iconUrls.large || player.leagueTier.iconUrls.small || '';
  }
  if (player && player.league && player.league.iconUrls) {
    return player.league.iconUrls.medium || player.league.iconUrls.small || player.league.iconUrls.tiny || '';
  }
  return '';
}

// 普通联赛图标
function getLeagueIcon(player) {
  if (!player || !player.league || !player.league.iconUrls) return '';
  return player.league.iconUrls.small || player.league.iconUrls.medium || player.league.iconUrls.tiny || '';
}

// 赛季段位图标
function getLeagueTierIcon(player) {
  if (!player || !player.leagueTier || !player.leagueTier.iconUrls) return '';
  return player.leagueTier.iconUrls.small || player.leagueTier.iconUrls.large || '';
}

// 传奇杯最佳奖杯：按优先级取多个来源
function getLegendBestTrophies(player) {
  if (!player || !player.legendStatistics) return 0;
  const ls = player.legendStatistics;
  const candidates = [
    ls.bestSeason && ls.bestSeason.trophies,
    ls.previousSeason && ls.previousSeason.trophies,
    ls.currentSeason && ls.currentSeason.trophies,
    ls.legendTrophies,
    ls.bestTrophies
  ];
  for (const v of candidates) {
    const n = Number(v || 0);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function normalizePlayerData(player) {
  if (!player) return null;

  // 英雄总级 (home village)
  const homeHeroes = (player.heroes || []).filter(h => h.village === 'home' || !h.village);
  const heroTotalLevel = homeHeroes.reduce((sum, h) => sum + (h.level || 0), 0);
  const heroMaxLevel = homeHeroes.reduce((sum, h) => sum + (h.maxLevel || 0), 0);
  const heroTotalCount = homeHeroes.length;

  // 兵种统计
  const homeTroops = (player.troops || []).filter(t => t.village === 'home' || !t.village);
  const troopMaxCount = homeTroops.filter(isMaxed).length;
  const troopTotalCount = homeTroops.length;

  // 法术统计
  const homeSpells = (player.spells || []).filter(s => s.village === 'home' || !s.village);
  const spellMaxCount = homeSpells.filter(isMaxed).length;
  const spellTotalCount = homeSpells.length;

  // 按 village 分组
  const heroesByVillage = { home: [], builderBase: [] };
  (player.heroes || []).forEach(h => {
    const key = h.village === 'builderBase' ? 'builderBase' : 'home';
    heroesByVillage[key].push({
      ...h,
      nameText: translateItemName(h.name),
      villageText: formatVillage(h.village || 'home'),
      isMaxed: isMaxed(h),
      gap: (h.maxLevel || 0) - (h.level || 0)
    });
  });

  const troopsByVillage = { home: [], builderBase: [] };
  (player.troops || []).forEach(t => {
    const key = t.village === 'builderBase' ? 'builderBase' : 'home';
    troopsByVillage[key].push({
      ...t,
      nameText: translateItemName(t.name),
      villageText: formatVillage(t.village || 'home'),
      isMaxed: isMaxed(t),
      gap: (t.maxLevel || 0) - (t.level || 0)
    });
  });

  const spellsByVillage = { home: [], builderBase: [] };
  (player.spells || []).forEach(s => {
    const key = s.village === 'builderBase' ? 'builderBase' : 'home';
    spellsByVillage[key].push({
      ...s,
      nameText: translateItemName(s.name),
      villageText: formatVillage(s.village || 'home'),
      isMaxed: isMaxed(s),
      gap: (s.maxLevel || 0) - (s.level || 0)
    });
  });

  const achievementsByVillage = { home: [], builderBase: [] };
  (player.achievements || []).forEach(a => {
    const key = a.village === 'builderBase' ? 'builderBase' : 'home';
    achievementsByVillage[key].push({
      ...a,
      nameText: translateAchievementName(a.name),
      villageText: formatVillage(a.village || 'home'),
      progress: getProgress(a.value || 0, a.target || 0),
      starsText: a.stars > 0 ? '★'.repeat(a.stars) + '☆'.repeat(Math.max(0, 3 - a.stars)) : '☆☆☆'
    });
  });

  // 装备
  const equipmentList = [];
  (player.heroes || []).forEach(h => {
    if (h.equipment && h.equipment.length > 0) {
      h.equipment.forEach(eq => {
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
  const rankText = player.rank ? formatNumber(player.rank) : '暂无';

  // 历史最高双值：bestLegendTrophies / bestTrophies
  let bestTrophiesPairText = '';
  const bestLegend = getLegendBestTrophies(player);
  const bestTrophies = Number(player.bestTrophies || 0);
  if (bestLegend > 0 && bestTrophies > 0) {
    bestTrophiesPairText = formatNumber(bestLegend) + '/' + formatNumber(bestTrophies);
  } else if (bestTrophies > 0) {
    bestTrophiesPairText = formatNumber(bestTrophies);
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
    achievementsByVillage,
    equipmentList,
    // 头像：优先赛季段位图标
    avatarIconUrl: getPlayerAvatarIcon(player),
    clanBadgeUrl: getClanBadgeUrl(player.clan),
    // 普通联赛图标（用于 chip）
    leagueIconUrl: getLeagueIcon(player),
    // 赛季段位图标（用于 chip 和头像区）
    leagueTierIconUrl: getLeagueTierIcon(player),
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
    bestTrophiesText: formatNumber(player.bestTrophies),
    bestTrophiesPairText,
    warStarsText: formatNumber(player.warStars),
    donationsText: formatNumber(player.donations),
    donationsReceivedText: formatNumber(player.donationsReceived),
    clanCapitalContributionsText: formatNumber(player.clanCapitalContributions),
    attackWinsText: formatNumber(player.attackWins),
    defenseWinsText: formatNumber(player.defenseWins),
    rankText,
    // 大本营图标
    townHallIconUrl: iconService.getTownHallIcon(player.townHallLevel)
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
    collapseAchievements: true,
    collapseLabels: true,
    collapsePlayerHouse: true,
    collapseBuilderBase: true,
    showIncompleteOnly: false,
    clanWarStatus: 'none',
    targetTag: ''
  },

  onLoad(options) {
    if (iconService.onManifestUpdated) {
      this.offIconManifestUpdated = iconService.onManifestUpdated(() => {
        if (this.data.playerFull) {
          const processed = normalizePlayerData(this.data.playerFull);
          this.setData({ playerProcessed: processed });
        }
      });
    }

    iconService.initIconManifest({ backgroundRefresh: true }).catch(console.warn);

    const tag = options.tag;
    if (tag) {
      this.setData({ targetTag: decodeURIComponent(tag) });
      this.loadPlayerDetail(decodeURIComponent(tag));
    } else {
      this.setData({ loading: false, error: '未提供玩家标签' });
    }
  },

  onUnload() {
    if (this.offIconManifestUpdated) {
      this.offIconManifestUpdated();
      this.offIconManifestUpdated = null;
    }
  },

  loadPlayerDetail(tag) {
    this.setData({ loading: true, error: null });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getPlayer', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          const player = res.result.data;
          const processed = normalizePlayerData(player);
          this.setData({
            loading: false,
            playerFull: player,
            playerProcessed: processed
          });
          this.loadClanWarStatus(player.clan ? player.clan.tag : '');
        } else {
          this.setData({ loading: false, error: (res.result && res.result.reason) || '获取玩家信息失败' });
        }
      },
      fail: (err) => {
        console.error('loadPlayerDetail fail', err);
        this.setData({ loading: false, error: '网络请求失败，请重试' });
      }
    });
  },

  loadClanWarStatus(clanTag) {
    if (!clanTag) {
      this.setData({ clanWarStatus: 'none' });
      return;
    }
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCurrentWar', tag: clanTag },
      success: (res) => {
        const warData = res.result && res.result.data;
        if (warData && warData.state && warData.state !== 'notInWar') {
          this.setData({ clanWarStatus: 'war' });
        } else {
          wx.cloud.callFunction({
            name: 'cocApiService',
            data: { action: 'getLeagueGroup', tag: clanTag },
            success: (cwlRes) => {
              if (cwlRes.result && cwlRes.result.ok && cwlRes.result.data && cwlRes.result.data.state) {
                this.setData({ clanWarStatus: 'cwl' });
              } else {
                this.setData({ clanWarStatus: 'none' });
              }
            }
          });
        }
      }
    });
  },

  goHomeworld() {
    const tag = this.data.targetTag;
    if (tag) {
      wx.navigateTo({ url: `/pages/homeworld/index/index?tag=${encodeURIComponent(tag)}` });
    }
  },

  goLeagueRecord() {
    const tag = this.data.targetTag;
    if (tag) {
      wx.navigateTo({ url: `/pages/leaguerecord/index/index?playerTag=${encodeURIComponent(tag)}` });
    }
  },

  goClanDetail() {
    if (this.data.playerProcessed && this.data.playerProcessed.clan) {
      const targetTag = this.data.playerProcessed.clan.tag;
      const pages = getCurrentPages();
      
      if (pages.length >= 2) {
        const prevPage = pages[pages.length - 2];
        if (prevPage.route === 'pages/clan/detail/detail') {
          const prevTag = prevPage.data.clanTag || prevPage.options.tag;
          if (prevTag && decodeURIComponent(prevTag) === targetTag) {
            wx.navigateBack({ delta: 1 });
            return;
          }
        }
      }

      if (pages.length >= 9) {
        wx.redirectTo({
          url: `/pages/clan/detail/detail?tag=${encodeURIComponent(targetTag)}`
        });
        return;
      }

      wx.navigateTo({
        url: `/pages/clan/detail/detail?tag=${encodeURIComponent(targetTag)}`
      });
    }
  },



  goClanWarStatus() {
    const clanTag = this.data.playerProcessed && this.data.playerProcessed.clan && this.data.playerProcessed.clan.tag;
    if (!clanTag) return;
    const status = this.data.clanWarStatus;
    if (status === 'cwl') {
      wx.navigateTo({ url: '/pages/league/stats/stats?tag=' + encodeURIComponent(clanTag) });
    } else if (status === 'war') {
      wx.navigateTo({ url: '/pages/currentwar/index/index?tag=' + encodeURIComponent(clanTag) });
    }
  },

  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  toggleIncompleteOnly() {
    this.setData({ showIncompleteOnly: !this.data.showIncompleteOnly });
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  onRetry() {
    if (this.data.targetTag) {
      this.loadPlayerDetail(this.data.targetTag);
    }
  },

  onShareAppMessage() {
    return {
      title: this.data.playerProcessed ? `${this.data.playerProcessed.name} 的玩家名片` : '玩家名片',
      path: `/pages/player/detail/detail?tag=${encodeURIComponent(this.data.targetTag)}`
    };
  }
});