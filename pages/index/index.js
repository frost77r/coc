Page({
  data: {
    clanTag: '',
    clanInfo: null,
    loading: false
  },

  onLoad() {
    const cached = wx.getStorageSync('clanTag');
    if (cached) {
      this.setData({ clanTag: cached });
    }
  },

  onClanTagInput(e) {
    this.setData({ clanTag: e.detail.value });
  },

  fetchClanInfo() {
    let tag = this.data.clanTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) {
      tag = '#' + tag;
    }

    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: {
        action: 'getClan',
        tag: tag
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ clanInfo: res.result.data });
          wx.setStorageSync('clanTag', tag);
          wx.showToast({ title: '读取成功', icon: 'success' });
        } else {
          this.handleApiError(res.result);
        }
      },
      fail: (err) => {
        console.error('云函数调用失败:', err);
        wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  handleApiError(result) {
    if (!result) {
      wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      return;
    }
    const status = result.status;
    const reason = result.reason || '';
    const msg = result.message || '';

    if (status === 403 && reason === 'invalidIp') {
      wx.showModal({
        title: 'IP 未授权',
        content: 'Clash API Key 绑定 IP 与当前云函数出口 IP 不一致，请检查 Clash API 后台 Allowed IP。',
        showCancel: false
      });
    } else if (status === 403 && reason === 'invalidAuthorization') {
      wx.showModal({
        title: 'API Key 无效',
        content: 'Clash API Key 无效或未配置。',
        showCancel: false
      });
    } else if (status === 404) {
      wx.showToast({ title: '标签不存在或格式错误', icon: 'none' });
    } else if (msg.includes('未配置 COC_API_KEY')) {
      wx.showModal({
        title: '配置错误',
        content: msg,
        showCancel: false
      });
    } else {
      wx.showToast({ title: msg || '请求失败', icon: 'none' });
    }
  },

  // 工具箱导航
  goClanSearch() {
    // 部落查询：复用首页已有的部落信息读取功能，滚动到顶部
    wx.showToast({ title: '请在上方输入部落标签查询', icon: 'none' });
  },

  goPlayerSearch() {
    wx.navigateTo({ url: '/pages/signup/signup?mode=query' });
  },

  goSignup() {
    wx.navigateTo({ url: '/pages/signup/signup' });
  },

  goRoster() {
    wx.showToast({ title: '阵容整理功能开发中', icon: 'none' });
  },

  goWarStats() {
    wx.showToast({ title: '战绩统计功能开发中', icon: 'none' });
  },

  goSettings() {
    wx.navigateTo({ url: '/pages/admin/admin' });
  }
});
