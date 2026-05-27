Page({
  data: {
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,
    loading: false,
    loadingBind: false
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

    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'bindPlayer', playerTag: tag, token: this.data.apiToken.trim() },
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
          wx.showToast({ title: '绑定成功', icon: 'success' });
          // 更新本地缓存
          wx.setStorageSync('defaultPlayer', player);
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
    wx.showToast({ title: '已绑定成功', icon: 'success' });
    setTimeout(() => {
      wx.navigateBack();
    }, 1200);
  }
});
