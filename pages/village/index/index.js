Page({
  data: {
    players: [],
    loaded: false
  },

  onShow() {
    this.loadPlayers();
  },

  loadPlayers() {
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ players: res.result.players || [], loaded: true });
          if (res.result.players && res.result.players.length > 0) {
            const defaultTag = res.result.defaultPlayerTag;
            const defaultP = res.result.players.find(p => p.playerTag === defaultTag) || res.result.players[0];
            wx.setStorageSync('defaultPlayer', defaultP);
          }
        } else {
          this.setData({ players: [], loaded: true });
        }
      },
      fail: () => {
        this.setData({ players: [], loaded: true });
      }
    });
  },

  goBind() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  goDetail(e) {
    const tag = e.currentTarget.dataset.tag;
    wx.navigateTo({ url: '/pages/village/detail/detail?tag=' + encodeURIComponent(tag) });
  },

  setDefault(e) {
    const tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '设置中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'setDefaultPlayer', playerTag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已设为默认', icon: 'success' });
          this.loadPlayers();
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
        }
      },
      fail: () => { wx.showToast({ title: '网络请求失败', icon: 'none' }); },
      complete: () => { wx.hideLoading(); }
    });
  },

  syncPlayer(e) {
    const tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '同步中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'syncPlayer', playerTag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '同步成功', icon: 'success' });
          this.loadPlayers();
        } else {
          wx.showToast({ title: '同步失败', icon: 'none' });
        }
      },
      fail: () => { wx.showToast({ title: '网络请求失败', icon: 'none' }); },
      complete: () => { wx.hideLoading(); }
    });
  },

  removePlayer(e) {
    const tag = e.currentTarget.dataset.tag;
    const name = e.currentTarget.dataset.name || '该账号';
    wx.showModal({
      title: '确认删除',
      content: '确定要删除绑定「' + name + '」吗？',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' });
          wx.cloud.callFunction({
            name: 'accountService',
            data: { action: 'removePlayer', playerTag: tag },
            success: (r) => {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已删除', icon: 'success' });
                this.loadPlayers();
              } else {
                wx.showToast({ title: '删除失败', icon: 'none' });
              }
            },
            fail: () => { wx.showToast({ title: '网络请求失败', icon: 'none' }); },
            complete: () => { wx.hideLoading(); }
          });
        }
      }
    });
  }
});
