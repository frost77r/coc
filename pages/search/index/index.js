// pages/search/index/index.js
// 部落搜索页面

Page({
  data: {
    keyword: '',
    loading: false,
    error: '',
    results: [],
    hasSearched: false,
    // 筛选
    warFrequency: '',
    warFrequencyOptions: [
      { value: '', label: '全部' },
      { value: 'always', label: '始终' },
      { value: 'moreThanOncePerWeek', label: '一周多次' },
      { value: 'oncePerWeek', label: '一周一次' },
      { value: 'lessThanOncePerWeek', label: '一周少于一次' },
      { value: 'never', label: '不打' }
    ],
    minClanLevel: '',
    minMembers: '',
    showFilter: false
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  toggleFilter() {
    this.setData({ showFilter: !this.data.showFilter });
  },

  setWarFrequency(e) {
    const { value } = e.currentTarget.dataset;
    this.setData({ warFrequency: value });
  },

  setMinLevel(e) {
    const val = parseInt(e.detail.value) || '';
    this.setData({ minClanLevel: val });
  },

  setMinMembers(e) {
    const val = parseInt(e.detail.value) || '';
    this.setData({ minMembers: val });
  },

  resetFilter() {
    this.setData({
      warFrequency: '',
      minClanLevel: '',
      minMembers: ''
    });
  },

  onSearch() {
    const { keyword } = this.data;
    if (!keyword.trim()) {
      wx.showToast({ title: '请输入部落名称', icon: 'none' });
      return;
    }
    this.doSearch();
  },

  doSearch() {
    const { keyword, warFrequency, minClanLevel, minMembers } = this.data;

    this.setData({ loading: true, error: '', results: [], hasSearched: true });

    const query = {
      name: keyword.trim(),
      limit: 20
    };

    if (warFrequency) query.warFrequency = warFrequency;
    if (minClanLevel) query.minClanLevel = minClanLevel;
    if (minMembers) query.minMembers = minMembers;

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'searchClans', ...query },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          this.setData({
            error: result.message || '搜索失败',
            loading: false
          });
          return;
        }

        const items = (result.data.items || []).map(item => ({
          ...item,
          badgeUrl: item.badgeUrls
            ? (item.badgeUrls.small || item.badgeUrls.medium || '')
            : '',
          warFrequencyText: this.translateWarFrequency(item.warFrequency),
          typeText: this.translateType(item.type)
        }));

        this.setData({ results: items, loading: false });
      },
      fail: () => {
        this.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  translateWarFrequency(freq) {
    const map = {
      always: '始终开战',
      moreThanOncePerWeek: '一周多次',
      oncePerWeek: '一周一次',
      lessThanOncePerWeek: '一周少于一次',
      never: '不打'
    };
    return map[freq] || freq || '';
  },

  translateType(type) {
    const map = {
      open: '开放',
      inviteOnly: '邀请制',
      closed: '关闭'
    };
    return map[type] || type || '';
  },

  onClear() {
    this.setData({ keyword: '', results: [], hasSearched: false, error: '' });
  },

  onPullDownRefresh() {
    if (this.data.keyword) {
      this.doSearch();
    }
    wx.stopPullDownRefresh();
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  }
});
