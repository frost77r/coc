const { callApi } = require('../../../utils/api');
var cocDomain = require('../../../utils/cache/domains/coc');
var bindingDomain = require('../../../utils/cache/domains/binding');
var cocI18n = require('../../../utils/cocI18n');
var translateItemName = cocI18n.translateItemName;
var translateAchievementName = cocI18n.translateAchievementName;
var translateBuilderBaseLeagueName = cocI18n.translateBuilderBaseLeagueName;
var formatNumber = cocI18n.formatNumber;
var iconService = require('../../../utils/cocIconService');
var storageKeys = require('../../../utils/storageKeys');
var DEFAULT_PLAYER = storageKeys.DEFAULT_PLAYER;

// ========== 建筑大师基地完整目录 ==========

var BUILDER_TROOP_NAMES = [
  'Raged Barbarian', 'Sneaky Archer', 'Boxer Giant', 'Beta Minion',
  'Bomber', 'Baby Dragon', 'Cannon Cart', 'Night Witch',
  'Drop Ship', 'Power P.E.K.K.A', 'Hog Glider', 'Electrofire Wizard'
];

var BUILDER_HERO_NAMES = [
  'Battle Machine', 'Battle Copter'
];

var BUILDER_ICON_MAP = {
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
  var ownedMap = {};
  var fullNames = catalogNames.slice();
  (ownedList || []).forEach(function(item) {
    if (item && item.name) {
      ownedMap[item.name] = item;
      if (fullNames.indexOf(item.name) === -1) fullNames.push(item.name);
    }
  });
  return fullNames.map(function(name) {
    var owned = ownedMap[name];
    var iconUrl = iconService.getIconByType('building', BUILDER_ICON_MAP[name] || name);
    if (owned) {
      return Object.assign({}, owned, {
        nameText: translateItemName(owned.name),
        iconUrl: iconUrl,
        isMaxed: owned.level >= owned.maxLevel,
        gap: (owned.maxLevel || 0) - (owned.level || 0),
        isMissing: false
      });
    }
    return {
      name: name,
      nameText: translateItemName(name),
      level: 0,
      maxLevel: 0,
      village: 'builderBase',
      iconUrl: iconUrl,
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

  _loadedOnce: false,

  onLoad(options) {
    var self = this;
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(function() {
        if (self._rawPlayer) self.applyPlayer(self._rawPlayer);
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(function() {});
    var playerTag = options.playerTag ? decodeURIComponent(options.playerTag) : '';
    this.setData({ playerTag: playerTag });
    this.loadBuilderData(playerTag);
  },

  onUnload() {
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  loadBuilderData(playerTag, options) {
    var self = this;
    var opts = options || {};

    if (playerTag) {
      this.loadPlayerFull(playerTag, opts);
      return;
    }

    // 优先从本地读取 defaultPlayer 缓存加速渲染
    var localDefaultPlayer = wx.getStorageSync(DEFAULT_PLAYER);
    if (localDefaultPlayer && localDefaultPlayer.playerTag) {
      this.loadPlayerFull(localDefaultPlayer.playerTag, opts);
      // 如果直接命中缓存并且应用成功，则无需再调用 listPlayers 阻塞页面
      if (this.data.player) return;
    }

    // 获取默认玩家标签（支持双服合并列表）
    this.setData({ loading: !this._loadedOnce, error: '' });
    bindingDomain.getPlayers({ preferCache: !opts.forceRefresh, forceRefresh: !!opts.forceRefresh })
      .then(function(res) {
        var players = (res && Array.isArray(res.data)) ? res.data : [];
        if (players.length === 0) {
          self.setData({ error: '请先绑定或导入玩家账号', loading: false });
          return;
        }
        var defaultPlayerInfo = players.find(function(p) { return p.isDefault; }) || players[0];
        var defaultTag = defaultPlayerInfo && defaultPlayerInfo.playerTag;
        if (!defaultTag) {
          self.setData({ error: '请先绑定或导入玩家账号', loading: false });
          return;
        }
        wx.setStorageSync(DEFAULT_PLAYER, defaultPlayerInfo);
        self.loadPlayerFull(defaultTag, opts);
      }, function() {
        if (!self._loadedOnce) {
          self.setData({ error: '网络请求失败', loading: false });
        }
      });
  },

  loadPlayerFull(playerTag, options) {
    var self = this;
    var opts = options || {};
    this.setData({ loading: !this._loadedOnce, error: '' });

    cocDomain.getPlayerFull(playerTag, {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      staleOnError: true
    }).then(function(res) {
      var result = res.data || {};
      var player = result.data || result.player || result;
      if (player && player.tag) {
        self.applyPlayer(player);
        self._loadedOnce = true;
      } else {
        if (!self._loadedOnce) {
          self.setData({ error: '读取账号资料失败', loading: false });
        }
      }
    }).catch(function() {
      if (!self._loadedOnce) {
        self.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  applyPlayer(player) {
    if (!player) {
      this.setData({ error: '玩家数据为空', loading: false });
      return;
    }
    this._rawPlayer = player;

    var builderHallLevel = player.builderHallLevel || 0;
    if (!builderHallLevel) {
      this.setData({ player: player, builderData: null, loading: false, error: '' });
      return;
    }

    var ownedTroops = (player.troops || []).filter(function(t) { return t.village === 'builderBase'; });
    var ownedHeroes = (player.heroes || []).filter(function(h) { return h.village === 'builderBase'; });

    var troops = buildBuilderCatalog(BUILDER_TROOP_NAMES, ownedTroops);
    var heroes = buildBuilderCatalog(BUILDER_HERO_NAMES, ownedHeroes);

    var rawLeagueName = player.builderBaseLeague && player.builderBaseLeague.name;
    var leagueIcon = '';
    if (rawLeagueName) {
      var color = rawLeagueName.split(' ')[0].toLowerCase();
      leagueIcon = iconService.getIconByType('building', color);
    }

    var isCn = !!(player.isCn || player.region === 'cn');
    var ownedHeroCount = heroes.filter(function(h) { return !h.isMissing; }).length;
    var heroLevelSum = heroes.reduce(function(sum, h) { return sum + (h.level || 0); }, 0);
    var troopMaxedCount = troops.filter(function(t) { return !t.isMissing && t.isMaxed; }).length;
    var troopOwnedCount = troops.filter(function(t) { return !t.isMissing; }).length;

    var builderData = {
      isCn: isCn,
      builderHallLevel: builderHallLevel,
      bhIcon: iconService.getIconByType('building', 'bh' + builderHallLevel),
      builderBaseTrophies: isCn ? (heroLevelSum + ' 级') : formatNumber(player.builderBaseTrophies || 0),
      bestBuilderBaseTrophies: isCn ? (troopMaxedCount + '/' + troopOwnedCount + ' 满级') : formatNumber(player.bestBuilderBaseTrophies || 0),
      builderBaseLeagueName: isCn ? ('已解锁 ' + ownedHeroCount + ' 位夜世界英雄') : translateBuilderBaseLeagueName(rawLeagueName),
      primaryLabel: isCn ? '英雄总等级' : '当前奖杯',
      secondaryLabel: isCn ? '兵种满级' : '历史最高',
      showSecondaryRow: isCn ? (troopOwnedCount > 0) : true,
      leagueIcon: isCn ? iconService.getIconByType('building', 'warmachine') : leagueIcon,
      secondaryIcon: isCn ? iconService.getIconByType('building', 'pekka2') : leagueIcon,
      troops: troops,
      heroes: heroes
    };

    this.setData({
      player: {
        name: player.name,
        tag: player.tag,
        isCn: isCn,
        expLevel: isCn ? '' : player.expLevel,
        levelBgIconUrl: isCn ? '' : iconService.getStaticIcon('lv-bg')
      },
      builderData: builderData,
      loading: false,
      error: ''
    });
  },

  onRetry() {
    this._loadedOnce = false;
    this.loadBuilderData(this.data.playerTag, { forceRefresh: true, preferCache: false });
  },

  copyTag(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: function() { wx.showToast({ title: '已复制标签', icon: 'success' }); }
      });
    }
  },

  onPullDownRefresh() {
    if (this.data.playerTag) {
      this.loadPlayerFull(this.data.playerTag, { forceRefresh: true, preferCache: false });
    }
    wx.stopPullDownRefresh();
  }
});
