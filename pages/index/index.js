// ===== 工具函数 =====
const cache = require('../../utils/cache');
const { formatRole, formatWarPreference, formatVillage, translateItemName } = require('../../utils/cocI18n');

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

function getLeagueIcon(player) {
  if (!player || !player.league || !player.league.iconUrls) return '';
  return player.league.iconUrls.small || player.league.iconUrls.medium || player.league.iconUrls.tiny || '';
}

function getLeagueTierIcon(player) {
  if (!player || !player.leagueTier || !player.leagueTier.iconUrls) return '';
  return player.leagueTier.iconUrls.small || player.leagueTier.iconUrls.large || '';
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
    clanBadgeUrl: getClanBadgeUrl(player.clan),
    leagueIconUrl: getLeagueIcon(player),
    leagueTierIconUrl: getLeagueTierIcon(player),
    roleText: formatRole(player.role),
    warPreferenceText: formatWarPreference(player.warPreference)
  };
}

// ===== 页面 =====

Page({
  data: {
    // 状态
    loading: true,
    error: null,
    hasPlayer: false,

    // 列表数据
    defaultPlayerTag: '',
    playerList: [],

    // 完整玩家数据
    playerFull: null,
    playerProcessed: null,
    updatedAt: '',
    cacheAgeText: '',
    dataSource: '',
    cacheExpired: false,
    autoRefreshText: '30分钟自动刷新',

    // 折叠状态
    collapseHeroes: false,
    collapseEquipment: true,
    collapseTroops: true,
    collapseSpells: true,
    collapseAchievements: true,
    collapseLabels: true,
    collapsePlayerHouse: true,
    collapseRawJson: true,
    collapseBuilderBase: true,

    // 成就筛选
    showIncompleteOnly: false,

    // 原始 JSON（开发调试用，暂不展示）
    // rawJsonPreview: ''
  },

  onShow() {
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
    const { forceRefresh = false } = options;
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
        // let jsonPreview = '';
        // try {
        //   jsonPreview = JSON.stringify(cached.data, null, 2);
        //   if (jsonPreview.length > 5000) {
        //     jsonPreview = jsonPreview.substring(0, 5000) + '\n\n... (数据过长，已截断，点击复制查看完整数据)';
        //   }
        // } catch (e) {
        //   jsonPreview = 'JSON 序列化失败';
        // }

        this.setData({
          loading: false,
          error: null,
          playerFull: cached.data,
          playerProcessed: processed,
          updatedAt: cache.formatCacheTime(cached.savedAt),
          cacheAgeText: cache.formatAge(cached.ageMs),
          dataSource: 'cache',
          cacheExpired: false
          // rawJsonPreview: jsonPreview
        });

        // 更新默认玩家轻量缓存
        const listPlayer = this.data.playerList.find(p => p.playerTag === tag);
        if (listPlayer) {
          wx.setStorageSync('defaultPlayer', listPlayer);
        }
        return;
      }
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
            // let jsonPreview = '';
            // try {
            //   jsonPreview = JSON.stringify(cached.data, null, 2);
            //   if (jsonPreview.length > 5000) {
            //     jsonPreview = jsonPreview.substring(0, 5000) + '\n\n... (数据过长，已截断，点击复制查看完整数据)';
            //   }
            // } catch (e) {
            //   jsonPreview = 'JSON 序列化失败';
            // }
            this.setData({
              loading: false,
              error: null,
              playerFull: cached.data,
              playerProcessed: processed,
              updatedAt: cache.formatCacheTime(cached.savedAt),
              cacheAgeText: cache.formatAge(cached.ageMs),
              dataSource: 'stale-cache',
              cacheExpired: true
              // rawJsonPreview: jsonPreview
            });
            wx.showToast({ title: '网络请求失败，已展示本地缓存数据', icon: 'none' });
          } else {
            this.setData({ loading: false, error: msg });
          }
          return;
        }

        const player = res.result.data;
        const processed = normalizePlayerData(player);

        // 生成 JSON 预览（开发调试用，暂不生成）
        // let jsonPreview = '';
        // try {
        //   jsonPreview = JSON.stringify(player, null, 2);
        //   if (jsonPreview.length > 5000) {
        //     jsonPreview = jsonPreview.substring(0, 5000) + '\n\n... (数据过长，已截断，点击复制查看完整数据)';
        //   }
        // } catch (e) {
        //   jsonPreview = 'JSON 序列化失败';
        // }

        // 写入缓存
        cache.setCache(cacheKey, player);

        this.setData({
          loading: false,
          error: null,
          playerFull: player,
          playerProcessed: processed,
          updatedAt: cache.formatCacheTime(Date.now()),
          cacheAgeText: '刚刚',
          dataSource: 'network',
          cacheExpired: false
          // rawJsonPreview: jsonPreview
        });

        // 更新默认玩家轻量缓存
        const listPlayer = this.data.playerList.find(p => p.playerTag === tag);
        if (listPlayer) {
          wx.setStorageSync('defaultPlayer', listPlayer);
        }
      },
      fail: () => {
        // 网络失败时降级使用过期缓存
        const cached = cache.getCache(cacheKey);
        if (cached.hit) {
          const processed = normalizePlayerData(cached.data);
          // let jsonPreview = '';
          // try {
          //   jsonPreview = JSON.stringify(cached.data, null, 2);
          //   if (jsonPreview.length > 5000) {
          //     jsonPreview = jsonPreview.substring(0, 5000) + '\n\n... (数据过长，已截断，点击复制查看完整数据)';
          //   }
          // } catch (e) {
          //   jsonPreview = 'JSON 序列化失败';
          // }
          this.setData({
            loading: false,
            error: null,
            playerFull: cached.data,
            playerProcessed: processed,
            updatedAt: cache.formatCacheTime(cached.savedAt),
            cacheAgeText: cache.formatAge(cached.ageMs),
            dataSource: 'stale-cache',
            cacheExpired: true
            // rawJsonPreview: jsonPreview
          });
          wx.showToast({ title: '网络请求失败，已展示本地缓存数据', icon: 'none' });
        } else {
          this.setData({ loading: false, error: '网络请求失败，请重试' });
        }
      }
    });
  },

  // 刷新
  onRefresh() {
    this.loadPlayerFull({ forceRefresh: true });
  },

  // 切换账号
  onSwitchAccount() {
    wx.switchTab({ url: '/pages/village/index/index' });
  },

  // 去绑定
  goBindVillage() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  // 新增账号
  onAddAccount() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  // 重试
  onRetry() {
    this.loadPlayerFull();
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

  // 复制 JSON（开发调试用，暂不开放）
  // onCopyJson() {
  //   if (!this.data.playerFull) return;
  //   const json = JSON.stringify(this.data.playerFull, null, 2);
  //   wx.setClipboardData({
  //     data: json,
  //     success: () => {
  //       wx.showToast({ title: '已复制完整 JSON', icon: 'success' });
  //     }
  //   });
  // },

  // 分享
  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 我的账号',
      path: '/pages/index/index'
    };
  }
});
