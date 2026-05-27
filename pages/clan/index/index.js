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
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const clans = res.result.clans || [];
          const managed = clans.filter(c => c.type === 'manage');
          const followed = clans.filter(c => c.type === 'follow');
          this.setData({ managedClans: managed, followedClans: followed, loaded: true });
        } else {
          this.setData({ managedClans: [], followedClans: [], loaded: true });
        }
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
