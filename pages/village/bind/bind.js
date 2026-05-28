Page({
  data: {
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,
    tokenProvided: false,
    loading: false
  },

  onPlayerTagInput(e) {
    this.setData({ playerTag: e.detail.value, playerInfo: null, verified: null });
  },

  onTokenInput(e) {
    this.setData({ apiToken: e.detail.value });
  },

  fetchPlayer() {
    let tag = this.data.playerTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    const token = this.data.apiToken.trim();
    this.setData({ loading: true, tokenProvided: !!token });

    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'bindPlayer', playerTag: tag, token: token },
      success: (res) => {
        if (res.result && res.result.ok) {
          const player = res.result.player;
          this.setData({
            playerInfo: {
              name: player.playerName,
              townHallLevel: player.townHallLevel,
              trophies: player.trophies,
              clan: player.clanName ? { name: player.clanName, tag: player.clanTag } : null,
              heroTotalLevel: player.heroTotalLevel
            },
            verified: player.verified
          });
          // 根据验证状态显示不同 toast
          if (player.verified) {
            wx.showToast({ title: '绑定并验证成功', icon: 'success' });
          } else if (token) {
            wx.showToast({ title: '绑定成功，Token 验证失败', icon: 'none' });
          } else {
            wx.showToast({ title: '绑定成功，身份未验证', icon: 'success' });
          }
          // 保存完整轻量 player 到本地缓存
          wx.setStorageSync('defaultPlayer', player);
          // 通知村庄页和对战页刷新
          const app = getApp();
          app.globalData.needReloadVillage = true;
          app.globalData.needReloadWar = true;
        } else {
          const msg = (res.result && res.result.message) || '读取失败';
          wx.showToast({ title: msg, icon: 'none' });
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

  doBind() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  goFullProfile() {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
