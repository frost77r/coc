Page({
  data: {
    events: [],
    loading: false
  },

  onShow() {
    this.loadEvents();
  },

  loadEvents() {
    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'listMyManagedEvents' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ events: res.result.events || [] });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '加载失败', icon: 'none' });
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

  goCreateEvent() {
    wx.navigateTo({ url: '/pages/league/manage/create' });
  },

  goDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/league/manage/detail?id=' + id });
  },

  getStatusLabel(status) {
    const map = { open: '报名中', closed: '已关闭', archived: '已归档' };
    return map[status] || status;
  }
});
