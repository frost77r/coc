const { callApi } = require('../../../utils/api');
var groupDomain = require('../../../utils/cache/domains/group');

Page({
  data: {
    groupTag: '',
    searching: false,
    searchResult: null,
    searchError: '',
    joining: false
  },

  onGroupTagInput: function(e) {
    this._searchRequestId = (this._searchRequestId || 0) + 1;
    this.setData({ groupTag: e.detail.value, searching: false, searchResult: null, searchError: '' });
  },

  doSearch: function() {
    if (this.data.searching) return;
    var self = this;
    var tag = (this.data.groupTag || '').trim().toUpperCase();
    if (!tag) {
      wx.showToast({ title: '请输入部落组标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    var requestId = (this._searchRequestId || 0) + 1;
    this._searchRequestId = requestId;
    this.setData({ groupTag: tag, searching: true, searchResult: null, searchError: '' });

    groupDomain.searchGroups(tag, { preferCache: true, forceRefresh: false })
      .then(function(res) {
        if (self._searchRequestId !== requestId) return;
        self.setData({ searchResult: res.data, searching: false });
      })
      .catch(function() {
        if (self._searchRequestId !== requestId) return;
        self.setData({ searchError: '搜索失败', searching: false });
      });
  },

  doJoin: function() {
    if (this.data.joining) return;
    var self = this;
    var searchResult = this.data.searchResult;
    if (!searchResult || !searchResult.group) return;

    var group = searchResult.group;
    this.setData({ joining: true });

    callApi('groupService', {
      action: 'joinGroupByTag',
      groupId: group.groupId,
      displayName: '',
      avatarUrl: '',
      playerTag: ''
    })
      .then(function(res) {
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
      }, function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(function() {
        self.setData({ joining: false });
      });
  },

  goToDetail: function() {
    if (this.data.searchResult && this.data.searchResult.group) {
      wx.navigateTo({ url: '/pages/group/detail/detail?groupId=' + this.data.searchResult.group.groupId });
    }
  }
});
