var cocDomain = require('../../../utils/cache/domains/coc');
var cocI18n = require('../../../utils/cocI18n');
var translateAchievementName = cocI18n.translateAchievementName;
var translateAchievementInfo = cocI18n.translateAchievementInfo;
var storageKeys = require('../../../utils/storageKeys');
var DEFAULT_PLAYER = storageKeys.DEFAULT_PLAYER;
var iconService = require('../../../utils/cocIconService');

Page({
  data: {
    player: {
      name: '',
      tag: ''
    },
    achievements: {
      home: [],
      builderBase: []
    },
    currentTab: 'home',
    loading: false,
    error: '',
    isCnUnsupported: false
  },

  _loadedOnce: false,

  onLoad(options) {
    var playerTag = options.playerTag ? decodeURIComponent(options.playerTag) : null;

    // 如果没有传playerTag，尝试使用默认账号
    if (!playerTag) {
      var defaultPlayer = wx.getStorageSync(DEFAULT_PLAYER);
      if (defaultPlayer && (defaultPlayer.playerTag || defaultPlayer.tag)) {
        playerTag = defaultPlayer.playerTag || defaultPlayer.tag;
      }
    }

    if (!playerTag) {
      wx.showToast({ title: '未找到玩家信息', icon: 'none' });
      setTimeout(function() { wx.navigateBack(); }, 1000);
      return;
    }

    this._playerTag = playerTag;
    this.fetchPlayerInfo(playerTag);
  },

  fetchPlayerInfo(playerTag, options) {
    var opts = options || {};
    var self = this;
    this.setData({ loading: !this._loadedOnce, error: '' });

    return cocDomain.getPlayerFull(playerTag, {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh
    }).then(function(res) {
      var result = res.data || {};
      var player = result.data || result.player || result;
      if (player && player.tag) {
        self.processAchievements(player);
        self._loadedOnce = true;
      } else {
        if (!self._loadedOnce) self.setData({ error: '获取成就数据失败，请重试' });
        wx.showToast({ title: '获取成就失败', icon: 'none' });
      }
    }).catch(function() {
      if (!self._loadedOnce) {
        self.setData({ error: '网络请求失败，请检查网络后重试' });
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    }).then(function() {
      // finally
      self.setData({ loading: false });
    });
  },

  onRetry() {
    if (this._playerTag) {
      this.fetchPlayerInfo(this._playerTag, { forceRefresh: true, preferCache: false });
    }
  },

  processAchievements(playerData) {
    if (playerData && (playerData.isCn || playerData.region === 'cn')) {
      this.setData({
        isCnUnsupported: true,
        error: '',
        player: {
          name: playerData.name || '国服账号',
          tag: playerData.tag || '',
          expLevel: playerData.expLevel || 0
        },
        achievements: { home: [], builderBase: [] }
      });
      return;
    }

    var achievementsList = playerData.achievements || [];

    var achievementsByVillage = { home: [], builderBase: [] };

    achievementsList.forEach(function(a) {
      var key = a.village === 'builderBase' ? 'builderBase' : 'home';
      achievementsByVillage[key].push(Object.assign({}, a, {
        nameText: translateAchievementName(a.name),
        infoText: translateAchievementInfo(a.name, a.info),
        progress: a.target ? Math.min(Math.round((a.value || 0) / a.target * 100), 100) : 0
      }));
    });

    this.setData({
      isCnUnsupported: false,
      player: {
        name: playerData.name,
        tag: playerData.tag,
        expLevel: playerData.expLevel,
        levelBgIconUrl: iconService.getStaticIcon('lv-bg'),
        leagueIcon: iconService.getLeagueTierIcon(playerData),
        builderBaseLeagueIcon: playerData.builderBaseLeague && playerData.builderBaseLeague.iconUrls
          ? (playerData.builderBaseLeague.iconUrls.small || playerData.builderBaseLeague.iconUrls.tiny || '')
          : ''
      },
      achievements: achievementsByVillage
    });
  },

  goSwitchAccount() {
    wx.navigateTo({ url: '/pages/binding/manage/manage' });
  },

  switchTab(e) {
    var tab = e.currentTarget.dataset.tab;
    if (this.data.currentTab !== tab) {
      this.setData({ currentTab: tab });
    }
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
    if (this._playerTag) {
      Promise.resolve(this.fetchPlayerInfo(this._playerTag, { forceRefresh: true, preferCache: false }))
        .finally(function() { wx.stopPullDownRefresh(); });
    } else {
      wx.stopPullDownRefresh();
    }
  }
});
