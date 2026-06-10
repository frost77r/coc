const cache = require('../../../utils/cache');
const { translateItemName, translateAchievementName, translateBuilderBaseLeagueName, formatNumber } = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');

// ========== 建筑大师基地完整目录 ==========

const BUILDER_TROOP_NAMES = [
  'Raged Barbarian', 'Sneaky Archer', 'Boxer Giant', 'Beta Minion',
  'Bomber', 'Baby Dragon', 'Cannon Cart', 'Night Witch',
  'Drop Ship', 'Power P.E.K.K.A', 'Hog Glider', 'Electrofire Wizard'
];

const BUILDER_HERO_NAMES = [
  'Battle Machine', 'Battle Copter'
];

const BUILDER_ICON_MAP = {
  'Raged Barbarian': 'barbarian2',
  'Sneaky Archer': 'archer2',
  'Boxer Giant': 'giant2',
  'Beta Minion': 'gargoyle2',
  'Bomber': 'bomber2',
  'Baby Dragon': 'babydragon',
  'Cannon Cart': 'moving-cannon',
  'Night Witch': 'dark-witch',
  'Drop Ship': 'balloon2',
  'Power P.E.K.K.A': 'pekka2',
  'Hog Glider': 'hog-glider',
  'Electrofire Wizard': 'electrofire-wizard',
  'Battle Machine': 'warmachine',
  'Battle Copter': 'battle-copter'
};

function buildBuilderCatalog(catalogNames, ownedList) {
  const ownedMap = {};
  (ownedList || []).forEach(item => {
    if (item && item.name) ownedMap[item.name] = item;
  });
  return catalogNames.map(name => {
    const owned = ownedMap[name];
    const iconUrl = iconService.getIconByType('building', BUILDER_ICON_MAP[name] || name);
    if (owned) {
      return {
        ...owned,
        nameText: translateItemName(owned.name),
        iconUrl,
        isMaxed: owned.level >= owned.maxLevel,
        gap: (owned.maxLevel || 0) - (owned.level || 0),
        isMissing: false
      };
    }
    return {
      name,
      nameText: translateItemName(name),
      level: 0,
      maxLevel: 0,
      village: 'builderBase',
      iconUrl,
      isMaxed: false,
      gap: 0,
      isMissing: true
    };
  });
}

Page({
  data: {
    loading: true,
    error: '',
    player: null,
    builderData: null,
    playerTag: ''
  },

  onLoad(options) {
    let playerTag = options.playerTag ? decodeURIComponent(options.playerTag) : '';
    this.setData({ playerTag });
    this.loadBuilderData(playerTag);
  },

  loadBuilderData(playerTag) {
    this.setData({ loading: true, error: '' });

    if (playerTag) {
      this.loadPlayerFull(playerTag);
      return;
    }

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

    const ownedTroops = (player.troops || []).filter(t => t.village === 'builderBase');
    const ownedHeroes = (player.heroes || []).filter(h => h.village === 'builderBase');

    const troops = buildBuilderCatalog(BUILDER_TROOP_NAMES, ownedTroops);
    const heroes = buildBuilderCatalog(BUILDER_HERO_NAMES, ownedHeroes);

    const rawLeagueName = player.builderBaseLeague && player.builderBaseLeague.name;
    let leagueIcon = '';
    if (rawLeagueName) {
      const color = rawLeagueName.split(' ')[0].toLowerCase();
      leagueIcon = iconService.getIconByType('building', color);
    }

    const builderData = {
      builderHallLevel,
      bhIcon: iconService.getIconByType('building', 'bh' + builderHallLevel),
      builderBaseTrophies: formatNumber(player.builderBaseTrophies || 0),
      bestBuilderBaseTrophies: formatNumber(player.bestBuilderBaseTrophies || 0),
      builderBaseLeagueName: translateBuilderBaseLeagueName(rawLeagueName),
      leagueIcon,
      troops,
      heroes
    };

    this.setData({
      player: {
        name: player.name,
        tag: player.tag,
        expLevel: player.expLevel,
        levelBgIconUrl: iconService.getStaticIcon('lv-bg')
      },
      builderData,
      loading: false,
      error: ''
    });
  },

  onRetry() {
    this.loadBuilderData(this.data.playerTag);
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  }
});
