const { callApi } = require('../../utils/api');
// ===== 工具函数 =====
const cache = require('../../utils/cache');
const bindingDomain = require('../../utils/cache/domains/binding');
const warStatus = require('../../utils/warStatus');
const {
  formatRole, formatWarPreference, formatVillage, translateItemName,
  translateLeagueName, translateLeagueTierName, translateLeagueTierId, translateBuilderBaseLeagueName,
  formatNumber
} = require('../../utils/cocI18n');
const iconService = require('../../utils/cocIconService');
const haptics = require('../../utils/haptics');

function isMaxed(item) {
  return item.level >= item.maxLevel;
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

function getOldLeagueIcon(player) {
  if (!player || !player.league || !player.league.iconUrls) return '';
  return player.league.iconUrls.small || player.league.iconUrls.medium || player.league.iconUrls.tiny || '';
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

  // 历史最高双值：bestLegendTrophies / bestTrophies
  let historyBestTrophiesText = '';
  const bestLegend = getLegendBestTrophies(player);
  const bestTrophies = Number(player.bestTrophies || 0);
  const oldLeagueIconUrl = getOldLeagueIcon(player);
  if (bestLegend > 0 && bestTrophies > 0) {
    historyBestTrophiesText = formatNumber(bestLegend) + '/' + formatNumber(bestTrophies);
  } else if (bestLegend > 0) {
    historyBestTrophiesText = formatNumber(bestLegend);
  } else if (bestTrophies > 0) {
    historyBestTrophiesText = formatNumber(bestTrophies);
  }

  return {
    tag: player.tag || '',
    name: player.name || '',
    expLevel: player.expLevel || 0,
    townHallLevel: player.townHallLevel || 0,
    builderHallLevel: player.builderHallLevel || 0,
    verified: !!player.verified,
    clan: player.clan ? {
      tag: player.clan.tag || '',
      name: player.clan.name || '',
      clanLevel: player.clan.clanLevel || 0
    } : null,
    clanBadgeUrl: getClanBadgeUrl(player.clan),
    leagueTierIconUrl: getLeagueTierIcon(player),
    oldLeagueIconUrl,
    roleText: formatRole(player.role),
    warPreferenceText: formatWarPreference(player.warPreference),
    warPreferenceClass: player.warPreference === 'in' ? 'war-in' : 'war-out',
    trophiesText: formatNumber(player.trophies),
    bestLegendTrophiesText: formatNumber(bestLegend),
    bestTrophiesText: formatNumber(player.bestTrophies),
    historyBestTrophiesText,
    warStarsText: formatNumber(player.warStars),
    donationsText: formatNumber(player.donations),
    donationsReceivedText: formatNumber(player.donationsReceived),
    attackWinsText: formatNumber(player.attackWins),
    defenseWinsText: formatNumber(player.defenseWins),
    levelBgIconUrl: iconService.getStaticIcon('lv-bg'),
    battleIconUrl: iconService.getStaticIcon('battle'),
    clanWarIconUrl: iconService.getStaticIcon('clan-war'),
    clanCwlIconUrl: iconService.getStaticIcon('clan-cwl'),
    townHallIconUrl: iconService.getTownHallIcon(player.townHallLevel),
    builderHallIconUrl: player.builderHallLevel ? iconService.getIconByType('building', 'bh' + player.builderHallLevel) : null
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

    // 列表数据（仅放视图所需字段；完整资料与列表存实例属性以降低 setData 传输量）
    defaultPlayerTag: '',

    // 精简视图资料
    playerProcessed: null,

    // 联赛报名入口
    leagueSignupEntry: null,
    loadingLeagueSignupEntry: false,

    // 战争状态: 'none' | 'war' | 'cwl'
    clanWarStatus: 'none',
    leagueSignupEntryLoadedAt: 0,
    leagueSignupEntryPlayerTag: ''
  },
  onLoad() {
    this._playerFull = null;
    this._playerList = [];
    // 监听 manifest 更新
    if (iconService.onManifestUpdated) {
      this.offIconManifestUpdated = iconService.onManifestUpdated(() => {
        if (this._playerFull) {
          const processed = normalizePlayerData(this._playerFull);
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
    const tabBar = typeof this.getTabBar === 'function' ? this.getTabBar() : null;
    if (tabBar && tabBar.syncSelectedByRoute) {
      tabBar.syncSelectedByRoute();
    }

    const app = getApp();
    const playersDirty = bindingDomain.peekPlayersDirty && bindingDomain.peekPlayersDirty();
    // 绑定/切换/删除账号后需要重新加载
    if (app.globalData.needReloadVillage || playersDirty) {
      app.globalData.needReloadVillage = false;
      this.setData({ loadedOnce: false });
      this.loadData({ forceRefresh: !!playersDirty });
      return;
    }
    // 已加载过且有数据，轻量刷新报名入口
    if (this.data.loadedOnce && this.data.playerProcessed && this.data.defaultPlayerTag) {
      this.loadLeagueSignupEntry(this._playerFull || this.data.playerProcessed);
      return;
    }
    this.loadData();
  },

  loadData(options = {}) {
    // 避免页面重复 onShow/重试时重复处理同一份绑定列表。
    if (this._playersLoading) return;
    this._playersLoading = true;
    const forceRefresh = !!options.forceRefresh;
    this.setData({ loading: true, error: null });
    bindingDomain.getPlayers({
      preferCache: !forceRefresh,
      forceRefresh: forceRefresh,
      backgroundRefresh: !forceRefresh
    })
      .then((res) => {
        this._playersLoading = false;
        const playerList = res.data || [];
        this._playerList = playerList;
        if (playerList.length === 0) {
          this._playerFull = null;
          wx.removeStorageSync('defaultPlayer');
          this.setData({
            loading: false,
            hasPlayer: false,
            defaultPlayerTag: '',
            playerProcessed: null,
            leagueSignupEntry: null,
            clanWarStatus: 'none'
          });
          return;
        }
        const defaultPlayer = playerList.find(p => p.isDefault);
        const defaultTag = defaultPlayer ? defaultPlayer.playerTag : '';
        const hasDefault = playerList.some(p => p.playerTag === defaultTag);
        const targetTag = hasDefault ? defaultTag : playerList[0].playerTag;

        this.setData({
          hasPlayer: true,
          defaultPlayerTag: targetTag
        });

        this.loadPlayerFull();
      }, () => {
        this._playersLoading = false;
        this.setData({ loading: false, error: '网络请求失败，请检查网络后重试' });
      });
  },

  loadPlayerFull(options = {}) {
    const { forceRefresh = false, showToast = false } = options;
    const tag = this.data.defaultPlayerTag;
    if (!tag) {
      this.setData({ loading: false });
      return Promise.resolve();
    }

    // 同一玩家的完整资料请求进行中时复用当前请求，避免重复 onShow/刷新触发并发请求。
    if (this._playerFullLoadingTag === tag && this._playerFullPromise) {
      return this._playerFullPromise;
    }

    const cacheKey = cache.makePlayerFullKey(tag);
    const listPlayer = (this._playerList || []).find(p => p.playerTag === tag);

    const applyPlayerView = (playerData, forceWarRefresh) => {
      const enriched = listPlayer ? { ...playerData, verified: !!(playerData.verified || listPlayer.verified) } : playerData;
      this._playerFull = enriched;
      const processed = normalizePlayerData(enriched);
      this.setData({
        loading: false,
        error: null,
        playerProcessed: processed,
        loadedOnce: true
      });
      if (listPlayer) {
        wx.setStorageSync('defaultPlayer', listPlayer);
      }
      this.loadLeagueSignupEntry(enriched);
      this.loadClanWarStatus(enriched.clan ? enriched.clan.tag : '', { forceRefresh: !!forceWarRefresh });
    };

    // 非强制刷新时，优先读取缓存
    if (!forceRefresh) {
      const cached = cache.getCache(cacheKey);
      if (cached.hit && !cached.expired) {
        applyPlayerView(cached.data, false);
        return Promise.resolve();
      }
    } else {
      // 强制刷新时，先清空缓存确保完全重新拉取数据
      cache.removeCache(cacheKey);
    }

    // 缓存未命中或已过期，请求云函数
    this._playerFullLoadingTag = tag;
    const promise = callApi('accountService', { action: 'getPlayerFull', playerTag: tag, forceRefresh })
      .then((res) => {
        if (this._playerFullLoadingTag === tag) {
          this._playerFullLoadingTag = '';
          this._playerFullPromise = null;
        }
        if (!res.result || !res.result.ok) {
          const msg = (res.result && res.result.message) || '获取玩家资料失败';
          // 网络失败时降级使用过期缓存
          const cached = cache.getCache(cacheKey);
          if (cached.hit) {
            applyPlayerView(cached.data, false);
          } else {
            this.setData({ loading: false, error: msg });
          }
          if (showToast) wx.showToast({ title: '刷新失败', icon: 'none' });
          return;
        }

        const player = res.result.data;
        cache.setCache(cacheKey, player);
        applyPlayerView(player, forceRefresh);
        if (showToast) wx.showToast({ title: '已刷新', icon: 'success' });
      }, () => {
        if (this._playerFullLoadingTag === tag) {
          this._playerFullLoadingTag = '';
          this._playerFullPromise = null;
        }
        const cached = cache.getCache(cacheKey);
        if (cached.hit) {
          applyPlayerView(cached.data, false);
        } else {
          this.setData({ loading: false, error: '网络请求失败，请重试' });
        }
        if (showToast) wx.showToast({ title: '刷新失败', icon: 'none' });
      });

    this._playerFullPromise = promise;
    return promise;
  },

  // 下拉刷新
  onPullDownRefresh() {
    Promise.resolve(this.loadPlayerFull({ forceRefresh: true, showToast: true }))
      .finally(() => wx.stopPullDownRefresh());
  },

  // 刷新
  onRefresh() {
    this.loadPlayerFull({ forceRefresh: true, showToast: true });
  },

  // 切换账号
  onSwitchAccount() {
    const currentTag = this.data.defaultPlayerTag;
    const players = this._playerList || [];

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
    callApi('accountService', { action: 'setDefaultPlayer', playerTag: player.playerTag })
      .then((res) => {
        wx.hideLoading();
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        bindingDomain.invalidatePlayers();
        const updatedList = (this._playerList || []).map(p => ({
          ...p,
          isDefault: p.playerTag === player.playerTag
        }));
        this._playerList = updatedList;
        const nextDefault = updatedList.find(p => p.playerTag === player.playerTag) || player;
        wx.setStorageSync('defaultPlayer', nextDefault);
        const app = getApp();
        if (app && app.globalData) {
          app.globalData.needReloadWar = true;
        }
        this._playerFull = null;
        this.setData({
          defaultPlayerTag: player.playerTag,
          playerProcessed: null,
          leagueSignupEntry: null,
          leagueSignupEntryLoadedAt: 0,
          leagueSignupEntryPlayerTag: '',
          loadedOnce: false,
          loading: true,
          error: null
        });
        this.loadPlayerFull();
        wx.showToast({ title: '已切换账号', icon: 'success' });
      }, () => {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      });
  },

  // 新增账号
  onAddAccount() {
    wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
  },

  // 去绑定
  goBindVillage() {
    wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
  },

  // 重试
  onRetry() {
    this.loadPlayerFull();
  },

  // 加载联赛报名入口
  loadLeagueSignupEntry(player) {
    // 新逻辑：只要有 open 且未截止的 monthly_cwl 就显示入口，不再要求玩家在特定部落
    const playerTag = player ? (player.tag || '') : '';
    const now = Date.now();

    if (this.data.loadingLeagueSignupEntry) return;

    if (
      this.data.leagueSignupEntryPlayerTag === playerTag &&
      this.data.leagueSignupEntryLoadedAt &&
      now - this.data.leagueSignupEntryLoadedAt < 60 * 1000
    ) {
      return;
    }

    this.setData({ loadingLeagueSignupEntry: true });
    callApi('leagueService', {
      action: 'getSignupEntryForPlayer',
      playerTag: playerTag
    })
      .then((res) => {
        if (res.result && res.result.ok && res.result.visible && res.result.entry) {
          this.setData({
            leagueSignupEntry: res.result.entry,
            loadingLeagueSignupEntry: false,
            leagueSignupEntryLoadedAt: now,
            leagueSignupEntryPlayerTag: playerTag
          });
        } else {
          this.setData({
            leagueSignupEntry: null,
            loadingLeagueSignupEntry: false,
            leagueSignupEntryLoadedAt: now,
            leagueSignupEntryPlayerTag: playerTag
          });
        }
      }, () => {
        this.setData({
          leagueSignupEntry: null,
          loadingLeagueSignupEntry: false,
          leagueSignupEntryLoadedAt: now,
          leagueSignupEntryPlayerTag: playerTag
        });
      });
  },

  // 获取部落战状态
  async loadClanWarStatus(clanTag, options = {}) {
    if (!clanTag) {
      this.setData({ clanWarStatus: 'none' });
      return;
    }

    const requestTag = clanTag;
    this._warStatusTag = requestTag;
    const status = await warStatus.getClanWarStatus(requestTag, {
      forceRefresh: !!options.forceRefresh
    });
    if (this._warStatusTag === requestTag) {
      this.setData({ clanWarStatus: status });
    }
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

  // 复制标签
  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          haptics.success();
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  goGroup() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/group/index/index' });
  },

  goHomeworld() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/homeworld/index/index' });
  },

  // 跳转到绑定管理页
  goBindingManage() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/binding/manage/manage' });
  },

  goBuilderBase() {
    haptics.tap();
    const playerTag = this.data.playerProcessed && this.data.playerProcessed.tag;
    if (playerTag) {
      wx.navigateTo({ url: `/pages/builder/index/index?playerTag=${encodeURIComponent(playerTag)}` });
    } else {
      wx.showToast({ title: '没有找到账号信息', icon: 'none' });
    }
  },

  // 跳转到部落详情
  goClanDetail() {
    const player = this._playerFull || this.data.playerProcessed || {};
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
            wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
          }
        }
      });
      return;
    }

    // 从 _playerList 中获取当前账号信息
    const currentPlayer = (this._playerList || []).find(p => p.playerTag === playerTag);
    if (!currentPlayer) {
      wx.showToast({ title: '账号信息异常', icon: 'none' });
      return;
    }

    // 已认证绑定，直接进入
    const tag = encodeURIComponent(playerTag);
    wx.navigateTo({ url: `/pages/leaguerecord/index/index?tag=${tag}` });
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
