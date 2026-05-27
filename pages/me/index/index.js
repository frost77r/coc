Page({
  data: {
    defaultPlayer: null
  },

  onShow() {
    const player = wx.getStorageSync('defaultPlayer');
    if (player) {
      this.setData({ defaultPlayer: player });
    }
  },

  goVillage() {
    wx.switchTab({ url: '/pages/village/index/index' });
  },

  goAdmin() {
    wx.navigateTo({ url: '/pages/admin/admin' });
  },

  goOldSignup() {
    wx.navigateTo({ url: '/pages/signup/signup' });
  }
});
