Page({
  data: {
    hasPlayer: false,
    defaultPlayer: null,
    defaultClan: null
  },

  onShow() {
    this.loadUserData();
  },

  loadUserData() {
    // 读取本地缓存的默认玩家
    const defaultPlayer = wx.getStorageSync('defaultPlayer');
    const defaultClan = wx.getStorageSync('defaultClan');

    if (defaultPlayer && defaultPlayer.playerTag) {
      this.setData({
        hasPlayer: true,
        defaultPlayer: defaultPlayer,
        defaultClan: defaultClan || null
      });
    } else {
      // 尝试从云端加载
      this.loadFromCloud();
    }
  },

  loadFromCloud() {
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.players && res.result.players.length > 0) {
          const defaultTag = res.result.defaultPlayerTag;
          let player = res.result.players.find(p => p.playerTag === defaultTag) || res.result.players[0];

          wx.setStorageSync('defaultPlayer', player);
          this.setData({
            hasPlayer: true,
            defaultPlayer: player
          });
        } else {
          this.setData({ hasPlayer: false, defaultPlayer: null, defaultClan: null });
        }
      },
      fail: () => {
        this.setData({ hasPlayer: false });
      }
    });
  },

  goBindVillage() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  goVillage() {
    wx.switchTab({ url: '/pages/village/index/index' });
  },

  goClanDetail() {
    if (this.data.defaultClan) {
      wx.navigateTo({ url: '/pages/clan/detail/detail?tag=' + this.data.defaultClan.clanTag });
    }
  },

  goBindClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  goClanManage() {
    wx.switchTab({ url: '/pages/clan/index/index' });
  },

  goLeagueSignup() {
    wx.navigateTo({ url: '/pages/league/signup/signup' });
  },

  goLeagueStats() {
    wx.navigateTo({ url: '/pages/league/stats/stats' });
  }
});
