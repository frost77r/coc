Page({
  data: {
    groupTag: '',
    searching: false,
    searchResult: null,
    searchError: '',
    joining: false
  },

  onGroupTagInput(e) { this.setData({ groupTag: e.detail.value, searchResult: null, searchError: '' }); },

  doSearch() {
    let tag = this.data.groupTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落组标签', icon: 'none' });
      return;
    }

    this.setData({ searching: true, searchResult: null, searchError: '' });

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'searchGroupByTag', groupTag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ searchResult: res.result, searching: false });
        } else {
          this.setData({ searchError: (res.result && res.result.message) || '搜索失败', searching: false });
        }
      },
      fail: () => {
        this.setData({ searchError: '网络请求失败', searching: false });
      }
    });
  },

  doJoin() {
    const { searchResult } = this.data;
    if (!searchResult || !searchResult.group) return;

    const group = searchResult.group;
    this.setData({ joining: true });

    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'joinGroupByTag',
        groupId: group.groupId,
        displayName: '',
        avatarUrl: '',
        playerTag: ''
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          if (res.result.joined) {
            wx.showToast({ title: '加入成功', icon: 'success' });
            setTimeout(() => {
              wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + group.groupId });
            }, 800);
          } else if (res.result.pending) {
            wx.showToast({ title: '申请已提交，等待审核', icon: 'none', duration: 2000 });
            this.setData({ 'searchResult.pending': true });
          }
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ joining: false });
      }
    });
  },

  goToDetail() {
    if (this.data.searchResult && this.data.searchResult.group) {
      wx.navigateTo({ url: '/pages/group/detail/detail?groupId=' + this.data.searchResult.group.groupId });
    }
  }
});
