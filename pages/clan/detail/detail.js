Page({
  data: {
    clan: null,
    members: [],
    loading: true
  },

  onLoad(options) {
    if (options.tag) {
      const tag = decodeURIComponent(options.tag);
      this.loadClan(tag);
    }
  },

  loadClan(tag) {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ clan: res.result.data });
          this.loadMembers(tag);
        } else {
          this.setData({ clan: null, loading: false });
        }
      },
      fail: () => {
        this.setData({ clan: null, loading: false });
      }
    });
  },

  loadMembers(tag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getMembers', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ members: res.result.data.items || [] });
        }
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  }
});
