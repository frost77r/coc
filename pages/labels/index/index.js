// pages/labels/index/index.js
// 标签查询页面 - 部落标签 / 玩家标签

Page({
  data: {
    loading: true,
    error: '',
    activeTab: 'clan', // clan | player
    clanLabels: [],
    playerLabels: []
  },

  onLoad() {
    this.loadLabels();
  },

  switchTab(e) {
    const { key } = e.currentTarget.dataset;
    this.setData({ activeTab: key });
  },

  loadLabels() {
    this.setData({ loading: true, error: '' });

    // 同时加载两种标签
    const loadClan = new Promise((resolve) => {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: { action: 'getClanLabels', limit: 100 },
        success: (res) => resolve(res.result),
        fail: () => resolve({ ok: false })
      });
    });

    const loadPlayer = new Promise((resolve) => {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: { action: 'getPlayerLabels', limit: 100 },
        success: (res) => resolve(res.result),
        fail: () => resolve({ ok: false })
      });
    });

    Promise.all([loadClan, loadPlayer]).then(([clanRes, playerRes]) => {
      if (!clanRes.ok && !playerRes.ok) {
        this.setData({ error: '获取标签失败', loading: false });
        return;
      }

      this.setData({
        clanLabels: (clanRes.data && clanRes.data.items) || [],
        playerLabels: (playerRes.data && playerRes.data.items) || [],
        loading: false
      });
    });
  },

  onRefresh() {
    this.loadLabels();
  },

  onRetry() {
    this.loadLabels();
  },

  onPullDownRefresh() {
    this.loadLabels();
    wx.stopPullDownRefresh();
  }
});
