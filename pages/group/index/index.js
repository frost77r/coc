Page({
  data: {
    loading: true,
    groups: []
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    this.loadGroups();
  },

  loadGroups() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ groups: res.result.groups || [], loading: false });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => {
        this.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      }
    });
  },

  goToDetail(e) {
    const groupId = e.currentTarget.dataset.id;
    if (groupId) wx.setStorageSync('currentGroupId', groupId);
    wx.navigateTo({ url: '/pages/group/detail/detail?groupId=' + groupId });
  },

  goToCreate() {
    wx.navigateTo({ url: '/pages/group/edit/edit' });
  },

  goSearchGroup() {
    wx.navigateTo({ url: '/pages/group/search/search' });
  }
});
