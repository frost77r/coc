var groupDomain = require('../../../utils/cache/domains/group');

Page({
  data: {
    groupTag: '',
    searching: false,
    searchResult: null,
    searchError: '',
    joining: false
  },

  onGroupTagInput: function(e) { this.setData({ groupTag: e.detail.value, searchResult: null, searchError: '' }); },

  doSearch: function() {
    var self = this;
    var tag = this.data.groupTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落组标签', icon: 'none' });
      return;
    }

    this.setData({ searching: true, searchResult: null, searchError: '' });

    groupDomain.searchGroups(tag, { preferCache: true, forceRefresh: false })
      .then(function(res) {
        self.setData({ searchResult: res.data, searching: false });
      })
      .catch(function() {
        self.setData({ searchError: '搜索失败', searching: false });
      });
  },

  doJoin: function() {
    var self = this;
    var searchResult = this.data.searchResult;
    if (!searchResult || !searchResult.group) return;

    var group = searchResult.group;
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
      success: function(res) {
        if (res.result && res.result.ok) {
          // 加入成功后失效联盟列表缓存
          groupDomain.invalidateList();
          groupDomain.invalidateGroup(group.groupId);

          if (res.result.joined) {
            wx.showToast({ title: '加入成功', icon: 'success' });
            setTimeout(function() {
              wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + group.groupId });
            }, 800);
          } else if (res.result.pending) {
            wx.showToast({ title: '申请已提交，等待审核', icon: 'none', duration: 2000 });
            self.setData({ 'searchResult.pending': true });
          }
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: function() {
        self.setData({ joining: false });
      }
    });
  },

  goToDetail: function() {
    if (this.data.searchResult && this.data.searchResult.group) {
      wx.navigateTo({ url: '/pages/group/detail/detail?groupId=' + this.data.searchResult.group.groupId });
    }
  }
});
