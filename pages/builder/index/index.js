const cache = require('../../../utils/cache');
const { translateItemName, translateAchievementName, translateBuilderBaseLeagueName, formatNumber } = require('../../../utils/cocI18n');

Page({
  data: {
    loading: true,
    error: '',
    player: null,
    builderData: null
  },

  onLoad() {
    this.loadBuilderData();
  },

  loadBuilderData() {
    this.setData({ loading: true, error: '' });

    // 优先从本地读取 defaultPlayer 缓存加速渲染
    const { DEFAULT_PLAYER } = require('../../../utils/storageKeys');
    const localDefaultPlayer = wx.getStorageSync(DEFAULT_PLAYER);
    if (localDefaultPlayer && localDefaultPlayer.playerTag) {
      this.loadPlayerFull(localDefaultPlayer.playerTag);
      // 如果直接命中缓存并且应用成功，则无需再调用 listPlayers 阻塞页面
      if (this.data.player) return;
    }

    // 获取默认玩家标签
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.players || result.players.length === 0) {
          this.setData({ error: '请先绑定玩家账号', loading: false });
          return;
        }
        const defaultTag = result.defaultPlayerTag || result.players[0].playerTag;
        if (!defaultTag) {
          this.setData({ error: '请先绑定玩家账号', loading: false });
          return;
        }

        // 更新本地缓存
        const defaultPlayerInfo = result.players.find(p => p.playerTag === defaultTag) || result.players[0];
        wx.setStorageSync(DEFAULT_PLAYER, defaultPlayerInfo);

        this.loadPlayerFull(defaultTag);
      },
      fail: () => {
        if (!this.data.player) {
          this.setData({ error: '网络请求失败', loading: false });
        }
      }
    });
  },

  loadPlayerFull(playerTag) {
    const cacheKey = cache.makePlayerFullKey(playerTag);

    // 优先读缓存
    const cached = cache.getCache(cacheKey);
    if (cached.hit && !cached.expired) {
      this.applyPlayer(cached.data);
      return;
    }

    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'getPlayerFull', playerTag },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.data) {
          cache.setCache(cacheKey, result.data);
          this.applyPlayer(result.data);
        } else {
          // 降级使用过期缓存
          const expired = cache.getCache(cacheKey);
          if (expired.hit) {
            this.applyPlayer(expired.data);
          } else {
            this.setData({ error: result.message || '读取账号资料失败', loading: false });
          }
        }
      },
      fail: () => {
        const expired = cache.getCache(cacheKey);
        if (expired.hit) {
          this.applyPlayer(expired.data);
        } else {
          this.setData({ error: '网络请求失败', loading: false });
        }
      }
    });
  },

  applyPlayer(player) {
    if (!player) {
      this.setData({ error: '玩家数据为空', loading: false });
      return;
    }

    const builderHallLevel = player.builderHallLevel || 0;
    if (!builderHallLevel) {
      this.setData({ player, builderData: null, loading: false, error: '' });
      return;
    }

    const troops = (player.troops || [])
      .filter(t => t.village === 'builderBase')
      .map(t => ({
        ...t,
        nameText: translateItemName(t.name),
        isMaxed: t.level >= t.maxLevel,
        gap: (t.maxLevel || 0) - (t.level || 0)
      }));

    const heroes = (player.heroes || [])
      .filter(h => h.village === 'builderBase')
      .map(h => ({
        ...h,
        nameText: translateItemName(h.name),
        isMaxed: h.level >= h.maxLevel,
        gap: (h.maxLevel || 0) - (h.level || 0)
      }));

    const achievements = (player.achievements || [])
      .filter(a => a.village === 'builderBase')
      .map(a => ({
        ...a,
        nameText: translateAchievementName(a.name),
        starsText: a.stars > 0 ? '★'.repeat(a.stars) + '☆'.repeat(Math.max(0, 3 - a.stars)) : '☆☆☆',
        progress: a.target ? Math.min(Math.round((a.value || 0) / a.target * 100), 100) : 0
      }));

    const builderData = {
      builderHallLevel,
      builderBaseTrophies: formatNumber(player.builderBaseTrophies || 0),
      bestBuilderBaseTrophies: formatNumber(player.bestBuilderBaseTrophies || 0),
      builderBaseLeagueName: translateBuilderBaseLeagueName(player.builderBaseLeague && player.builderBaseLeague.name),
      troops,
      heroes,
      achievements
    };

    this.setData({
      player: {
        name: player.name,
        tag: player.tag
      },
      builderData,
      loading: false,
      error: ''
    });
  },

  onRetry() {
    this.loadBuilderData();
  }
});
