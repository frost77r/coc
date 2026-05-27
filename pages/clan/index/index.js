Page({
  data: {
    managedClans: [],
    followedClans: [],
    loaded: false
  },

  onShow() {
    this.loadClans();
  },

  loadClans() {
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        // 临时方案：从本地缓存读取部落数据
        const clans = wx.getStorageSync('boundClans') || [];
        const managed = clans.filter(c => c.type === 'manage');
        const followed = clans.filter(c => c.type === 'follow');
        this.setData({ managedClans: managed, followedClans: followed, loaded: true });
      },
      fail: () => {
        this.setData({ managedClans: [], followedClans: [], loaded: true });
      }
    });
  },

  goBindClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  goDetail(e) {
    const tag = e.currentTarget.dataset.tag;
    wx.navigateTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(tag) });
  }
});
