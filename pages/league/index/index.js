Page({
  data: {
    playerTag: '',
  },

  onShow() {
    this.loadCurrentPlayer();
  },

  loadCurrentPlayer() {
    try {
      const p = wx.getStorageSync('defaultPlayer');
      if (p && p.playerTag) {
        this.setData({ playerTag: p.playerTag });
      }
    } catch (e) {}
  },

  onItemTap(e) {
    const { url } = e.currentTarget.dataset;
    if (!url) return;

    // 排位赛战绩需要玩家标签
    if (url.indexOf('/pages/leaguerecord/index/index') !== -1) {
      const tag = this.data.playerTag;
      if (!tag) {
        wx.showToast({ title: '请先绑定玩家账号', icon: 'none' });
        return;
      }
      wx.navigateTo({ url: `/pages/leaguerecord/index/index?playerTag=${encodeURIComponent(tag)}` });
      return;
    }

    wx.navigateTo({ url });
  },

  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 部落冲突工具箱',
      path: '/pages/index/index'
    };
  }
});
