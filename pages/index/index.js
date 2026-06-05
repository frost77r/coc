// ===== 工具函数 =====
const cache = require('../../utils/cache');
const {
  formatRole, formatWarPreference, formatVillage, translateItemName,
  translateLeagueName, translateLeagueTierName, translateLeagueTierId, translateBuilderBaseLeagueName,
  translateAchievementName, formatNumber
} = require('../../utils/cocI18n');
const iconService = require('../../utils/cocIconService');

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
    // 状态
    loading: true,
    error: null,
    hasPlayer: false,
    loadedOnce: false,

    // 列表数据
    defaultPlayerTag: '',
    playerList: [],

    // 完整玩家数据
    playerFull: null,
    playerProcessed: null,

    // 折叠状态
    collapseHeroes: false,
    collapseEquipment: true,
    collapseTroops: true,
    collapseSpells: true,
    collapseAchievements: true,
    collapseLabels: true,
    collapsePlayerHouse: true,
    collapseBuilderBase: true,

    // 成就筛选
    showIncompleteOnly: false,

    // 联赛报名入口
    leagueSignupEntry: null,
    loadingLeagueSignupEntry: false,

    // 战争状态: 'none' | 'war' | 'cwl'
    clanWarStatus: 'none'
  },
  onLoad() {
    // 监听 manifest 更新
    if (iconService.onManifestUpdated) {
      this.offIconManifestUpdated = iconService.onManifestUpdated(() => {
        if (this.data.playerFull) {
          const processed = normalizePlayerData(this.data.playerFull);
          this.setData({ playerProcessed: processed });
        }
      });
    }

    // 独立请求/初始化图标 manifest，确保大本营等图标能正常解析
    iconService.initIconManifest({ backgroundRefresh: true }).catch(err => {
      console.warn('[index] init icon manifest failed:', err);
    });
  },

  onUnload() {
    if (this.offIconManifestUpdated) {
      this.offIconManifestUpdated();
      this.offIconManifestUpdated = null;
    }
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }

    const app = getApp();
    // 绑定/切换账号后需要重新加载
    if (app.globalData.needReloadVillage) {
      app.globalData.needReloadVillage = false;
      this.setData({ loadedOnce: false });
      this.loadData();
      return;
    }
    // 已加载过且有数据，轻量刷新报名入口
    if (this.data.loadedOnce && this.data.playerProcessed && this.data.defaultPlayerTag) {
      this.loadLeagueSignupEntry(this.data.playerFull || this.data.playerProcessed);
      return;
    }
    this.loadData();
  },

  loadData() {
    this.setData({ loading: true, error: null });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (!res.result || !res.result.ok || !res.result.players || res.result.players.length === 0) {
          this.setData({ loading: false, hasPlayer: false, playerList: [], defaultPlayerTag: '' });
          return;
        }
        const defaultTag = res.result.defaultPlayerTag || '';
        const playerList = res.result.players;
        const hasDefault = playerList.some(p => p.playerTag === defaultTag);

        this.setData({
          hasPlayer: true,
          playerList,
          defaultPlayerTag: hasDefault ? defaultTag : playerList[0].playerTag
        });

        this.loadPlayerFull();
      },
      fail: () => {
        this.setData({ loading: false, error: '网络请求失败，请检查网络后重试' });
      }
    });
  },

  loadPlayerFull(options = {}) {
    const { forceRefresh = false, showToast = false } = options;
    const tag = this.data.defaultPlayerTag;
    if (!tag) {
      this.setData({ loading: false });
      return;
    }

    const cacheKey = cache.makePlayerFullKey(tag);

    // 非强制刷新时，优先读取缓存
    if (!forceRefresh) {
      const cached = cache.getCache(cacheKey);
      if (cached.hit && !cached.expired) {
        const processed = normalizePlayerData(cached.data);
        this.setData({
          loading: false,
          error: null,
          playerFull: cached.data,
          playerProcessed: processed,
          loadedOnce: true
        });
        const listPlayer = this.data.playerList.find(p => p.playerTag === tag);
        if (listPlayer) {
          wx.setStorageSync('defaultPlayer', listPlayer);
        }
        this.loadLeagueSignupEntry(cached.data);
        this.loadClanWarStatus(cached.data.clan ? cached.data.clan.tag : '');
        return;
      }
    } else {
      // 强制刷新时，先清空缓存确保完全重新拉取数据
      cache.removeCache(cacheKey);
    }

    // 缓存未命中或已过期，请求云函数
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'getPlayerFull', playerTag: tag },
      success: (res) => {
        if (!res.result || !res.result.ok) {
          const msg = (res.result && res.result.message) || '获取玩家资料失败';
          // 网络失败时降级使用过期缓存
          const cached = cache.getCache(cacheKey);
          if (cached.hit) {
            const processed = normalizePlayerData(cached.data);
            this.setData({
              loading: false,
              error: null,
              playerFull: cached.data,
              playerProcessed: processed,
              loadedOnce: true
            });
            this.loadLeagueSignupEntry(cached.data);
            this.loadClanWarStatus(cached.data.clan ? cached.data.clan.tag : '');
          } else {
            this.setData({ loading: false, error: msg });
          }
          if (showToast) wx.showToast({ title: '刷新失败', icon: 'none' });
          return;
        }

        const player = res.result.data;
        const processed = normalizePlayerData(player);
        cache.setCache(cacheKey, player);

        this.setData({
          loading: false,
          error: null,
          playerFull: player,
          playerProcessed: processed,
          loadedOnce: true
        });

        const listPlayer = this.data.playerList.find(p => p.playerTag === tag);
        if (listPlayer) {
          wx.setStorageSync('defaultPlayer', listPlayer);
        }
        if (showToast) wx.showToast({ title: '已刷新', icon: 'success' });
        this.loadLeagueSignupEntry(player);
        this.loadClanWarStatus(player.clan ? player.clan.tag : '');
      },
      fail: () => {
        const cached = cache.getCache(cacheKey);
        if (cached.hit) {
          const processed = normalizePlayerData(cached.data);
          this.setData({
            loading: false,
            error: null,
            playerFull: cached.data,
            playerProcessed: processed,
            loadedOnce: true
          });
          this.loadLeagueSignupEntry(cached.data);
          this.loadClanWarStatus(cached.data.clan ? cached.data.clan.tag : '');
        } else {
          this.setData({ loading: false, error: '网络请求失败，请重试' });
        }
        if (showToast) wx.showToast({ title: '刷新失败', icon: 'none' });
      }
    });
  },

  // 下拉刷新
  onPullDownRefresh() {
    this.loadPlayerFull({ forceRefresh: true, showToast: true });
    // 延迟停止刷新动画，等数据加载完成
    setTimeout(() => wx.stopPullDownRefresh(), 1000);
  },

  // 刷新
  onRefresh() {
    this.loadPlayerFull({ forceRefresh: true, showToast: true });
  },

  // 切换账号
  onSwitchAccount() {
    const currentTag = this.data.defaultPlayerTag;
    const players = this.data.playerList || [];

    if (!players.length) {
      wx.showToast({ title: '暂无账号', icon: 'none' });
      return;
    }

    // 只显示切换列表，不显示删除
    const candidates = players.filter(p => p.playerTag !== currentTag);

    if (!candidates.length) {
      wx.showToast({ title: '当前暂无可切换账号', icon: 'none' });
      return;
    }

    wx.showActionSheet({
      itemList: candidates.map(p => {
        const name = p.playerName || p.name || '未命名';
        const tag = p.playerTag;
        const th = p.townHallLevel ? ' · TH' + p.townHallLevel : '';
        const bindType = p.bindTypeText || (p.verified ? '已认证' : '关注');
        return `[${bindType}] ${name} · ${tag}${th}`;
      }),
      success: (res) => {
        const selected = candidates[res.tapIndex];
        this._setDefaultPlayer(selected);
      }
    });
  },

  _setDefaultPlayer(player) {
    wx.showLoading({ title: '切换中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'setDefaultPlayer', playerTag: player.playerTag },
      success: (res) => {
        wx.hideLoading();
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        wx.setStorageSync('defaultPlayer', player);
        this.setData({
          defaultPlayerTag: player.playerTag,
          playerFull: null,
          playerProcessed: null,
          loadedOnce: false,
          loading: true,
          error: null
        });
        this.loadPlayerFull();
        wx.showToast({ title: '已切换账号', icon: 'success' });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      }
    });
  },

  // 新增账号
  onAddAccount() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  // 去绑定
  goBindVillage() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  // 重试
  onRetry() {
    this.loadPlayerFull();
  },

  // 加载联赛报名入口
  loadLeagueSignupEntry(player) {
    // 新逻辑：只要有 open 且未截止的 monthly_cwl 就显示入口，不再要求玩家在特定部落
    const playerTag = player ? (player.tag || '') : '';

    this.setData({ loadingLeagueSignupEntry: true });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'getSignupEntryForPlayer',
        playerTag: playerTag
      },
      success: (res) => {
        if (res.result && res.result.ok && res.result.visible && res.result.entry) {
          this.setData({
            leagueSignupEntry: res.result.entry,
            loadingLeagueSignupEntry: false
          });
        } else {
          this.setData({ leagueSignupEntry: null, loadingLeagueSignupEntry: false });
        }
      },
      fail: () => {
        this.setData({ leagueSignupEntry: null, loadingLeagueSignupEntry: false });
      }
    });
  },

  // 获取部落战状态
  loadClanWarStatus(clanTag) {
    if (!clanTag) {
      this.setData({ clanWarStatus: 'none' });
      return;
    }
    
    // 优先查询当前战争状态
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCurrentWar', tag: clanTag },
      success: (warRes) => {
        let isWar = false;
        if (warRes.result && warRes.result.ok && warRes.result.data && warRes.result.data.state && warRes.result.data.state !== 'notInWar') {
          isWar = true;
        }
        
        // 查询CWL状态
        wx.cloud.callFunction({
          name: 'cocApiService',
          data: { action: 'getLeagueGroup', tag: clanTag },
          success: (cwlRes) => {
            let isCwl = false;
            if (cwlRes.result && cwlRes.result.ok && cwlRes.result.data && cwlRes.result.data.state && cwlRes.result.data.state !== 'notInWar') {
              isCwl = true;
            }
            
            if (isCwl) {
               this.setData({ clanWarStatus: 'cwl' });
            } else if (isWar) {
               this.setData({ clanWarStatus: 'war' });
            } else {
               this.setData({ clanWarStatus: 'none' });
            }
          },
          fail: () => {
             this.setData({ clanWarStatus: isWar ? 'war' : 'none' });
          }
        });
      },
      fail: () => {
         // 降级只查联赛
         wx.cloud.callFunction({
           name: 'cocApiService',
           data: { action: 'getLeagueGroup', tag: clanTag },
           success: (cwlRes) => {
             if (cwlRes.result && cwlRes.result.ok && cwlRes.result.data && cwlRes.result.data.state && cwlRes.result.data.state !== 'notInWar') {
               this.setData({ clanWarStatus: 'cwl' });
             } else {
               this.setData({ clanWarStatus: 'none' });
             }
           },
           fail: () => this.setData({ clanWarStatus: 'none' })
         });
      }
    });
  },

  // 跳转联赛报名
  goLeagueSignup() {
    const entry = this.data.leagueSignupEntry;
    if (!entry) return;

    const joinToken = entry.joinToken || '';
    const joinCode = entry.joinCode || '';
    const eventId = entry.eventId || '';
    wx.navigateTo({
      url: `/pages/league/signup/signup?eventId=${eventId}&joinToken=${joinToken}&joinCode=${joinCode}`
    });
  },

  goToAbout() {
    wx.navigateTo({
      url: '/pages/about/index'
    });
  },

  // 复制标签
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

  goGroup() {
    wx.navigateTo({ url: '/pages/group/index/index' });
  },

  goHomeworld() {
    wx.navigateTo({ url: '/pages/homeworld/index/index' });
  },

  // 跳转到绑定管理页
  goBindingManage() {
    wx.navigateTo({ url: '/pages/binding/manage/manage' });
  },

  // 跳转到部落详情
  goClanDetail() {
    const player = this.data.playerFull || {};
    const clanTag = (player.clan && player.clan.tag) || '';

    if (!clanTag) {
      wx.showToast({
        title: '当前账号暂无部落信息',
        icon: 'none'
      });
      return;
    }

    const tag = encodeURIComponent(clanTag);
    wx.navigateTo({
      url: `/pages/clan/detail/detail?tag=${tag}`
    });
  },

  // 跳转到部落战状态页
  goClanWarStatus() {
    const status = this.data.clanWarStatus;
    if (status === 'none') {
      wx.showToast({ title: '当前未处于部落战或联赛状态', icon: 'none' });
      return;
    }
    
    // 确保 clanTag 已经存入 storage 供下一页使用
    const player = this.data.playerProcessed;
    if (player && player.clan) {
      wx.setStorageSync('selectedClanTag', player.clan.tag);
    }
    
    if (status === 'cwl') {
      // 联赛跳转到战绩页面（仅查看详情，无操作）
      wx.navigateTo({ url: '/pages/league/stats/stats' });
    } else if (status === 'war') {
      // 普通部落战跳转到战况页面
      wx.navigateTo({ url: '/pages/currentwar/index/index' });
    }
  },

  // 排位赛详情
  goLeagueRecord() {
    const playerTag = this.data.defaultPlayerTag;
    if (!playerTag) {
      wx.showModal({
        title: '需要添加账号',
        content: '请先添加玩家账号',
        confirmText: '去添加',
        success: (res) => {
          if (res.confirm) {
            wx.navigateTo({ url: '/pages/village/bind/bind' });
          }
        }
      });
      return;
    }

    // 从 playerList 中获取当前账号信息
    const currentPlayer = this.data.playerList.find(p => p.playerTag === playerTag);
    if (!currentPlayer) {
      wx.showToast({ title: '账号信息异常', icon: 'none' });
      return;
    }

    // 已认证绑定，直接进入
    const tag = encodeURIComponent(playerTag);
    wx.navigateTo({ url: `/pages/leaguerecord/index/index?playerTag=${tag}` });
  },

  // 折叠切换
  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  // 成就筛选切换
  toggleIncompleteOnly() {
    this.setData({ showIncompleteOnly: !this.data.showIncompleteOnly });
  },

  // 分享
  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 我的村庄',
      path: '/pages/index/index'
    };
  }
});
