Page({
  data: {
    playerTag: '',
    player: null,
    loading: true,
    loadingSync: false
  },

  onLoad(options) {
    if (options.tag) {
      const tag = decodeURIComponent(options.tag);
      this.setData({ playerTag: tag });
      this.loadDetail(tag);
    }
  },

  loadDetail(tag) {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const player = (res.result.players || []).find(p => p.playerTag === tag);
          if (player) {
            this.setData({ player: player, loading: false });
          } else {
            this.setData({ player: null, loading: false });
          }
        } else {
          this.setData({ player: null, loading: false });
        }
      },
      fail: () => {
        this.setData({ player: null, loading: false });
      }
    });
  },

  syncPlayer() {
    this.setData({ loadingSync: true });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'syncPlayer', playerTag: this.data.playerTag },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '同步成功', icon: 'success' });
          this.loadDetail(this.data.playerTag);
        } else {
          wx.showToast({ title: '同步失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingSync: false });
      }
    });
  }
});
