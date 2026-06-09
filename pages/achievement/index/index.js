const { translateAchievementName, translateAchievementInfo } = require('../../../utils/cocI18n');
const { DEFAULT_PLAYER } = require('../../../utils/storageKeys');
const iconService = require('../../../utils/cocIconService');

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
    loading: false
  },

  onLoad(options) {
    let playerTag = options.playerTag ? decodeURIComponent(options.playerTag) : null;
    
    // 如果没有传playerTag，尝试使用默认账号
    if (!playerTag) {
      const defaultPlayer = wx.getStorageSync(DEFAULT_PLAYER);
      if (defaultPlayer && (defaultPlayer.playerTag || defaultPlayer.tag)) {
        playerTag = defaultPlayer.playerTag || defaultPlayer.tag;
      }
    }

    if (!playerTag) {
      wx.showToast({ title: '未找到玩家信息', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1000);
      return;
    }

    this.fetchPlayerInfo(playerTag);
  },

  fetchPlayerInfo(playerTag) {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'getPlayerFull', playerTag },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.data) {
          this.processAchievements(result.data);
        } else {
          wx.showToast({ title: result.message || '获取成就失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  processAchievements(playerData) {
    const achievementsList = playerData.achievements || [];
    
    const achievementsByVillage = { home: [], builderBase: [] };
    
    achievementsList.forEach(a => {
      const key = a.village === 'builderBase' ? 'builderBase' : 'home';
      achievementsByVillage[key].push({
        ...a,
        nameText: translateAchievementName(a.name),
        infoText: translateAchievementInfo(a.name, a.info),
        progress: a.target ? Math.min(Math.round((a.value || 0) / a.target * 100), 100) : 0
      });
    });

    this.setData({
      player: {
        name: playerData.name,
        tag: playerData.tag,
        expLevel: playerData.expLevel,
        levelBgIconUrl: iconService.getStaticIcon('lv-bg'),
        leagueIcon: iconService.getLeagueTierIcon(playerData),
        builderBaseLeagueIcon: playerData.builderBaseLeague?.iconUrls?.small || playerData.builderBaseLeague?.iconUrls?.tiny || ''
      },
      achievements: achievementsByVillage
    });
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (this.data.currentTab !== tab) {
      this.setData({ currentTab: tab });
    }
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
