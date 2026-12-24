const { callApi } = require('../../../utils/api');
var groupCache = require('../../../utils/groupCache');
var leagueDomain = require('../../../utils/cache/domains/league');

Page({
  data: {
    currentGroupId: '',
    currentGroup: null,
    primaryLeagueActions: [
      { title: '开启联赛', iconText: '开', desc: '首领/副首领设置本月联赛', url: '/pages/league/setup/setup' },
      { title: '我要报名', iconText: '报', desc: '填写本期联赛报名信息', url: '/pages/league/signup/signup' }
    ],
    secondaryLeagueActions: [
      { title: '名单分配', iconText: '名', desc: '查看已报名成员', url: '/pages/league/manage/signups' },
      { title: '联赛名单', iconText: '联', desc: '按联赛种类分配部落', url: '/pages/league/roster/roster', disabled: false, status: '' }
    ],
    loading: true,
    error: '',
    groups: []
  },

  _loadingGroups: false,
  _pendingGroupsRefresh: false,
  _checkingLeagueSignup: false,

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar() && this.getTabBar().syncSelectedByRoute) {
      this.getTabBar().syncSelectedByRoute();
    }
    this.setData({ currentGroupId: wx.getStorageSync('currentGroupId') || '' });

    // peek 而非 consume，等请求真正发出后再 consume
    var dirty = groupCache.peekGroupListDirty();
    this.loadGroups({
      preferCache: true,
      forceRefresh: dirty,
      backgroundRefresh: true,
      showLoading: !(this.data.groups && this.data.groups.length)
    });
  },

  onPullDownRefresh() {
    this.loadGroups({ forceRefresh: true, preferCache: false, showLoading: false, source: 'pull' });
  },

  getRoleText(role) {
    return role === 'leader' ? '首领' : role === 'deputy' ? '副首领' : '成员';
  },

  syncCurrentGroup(groups) {
    if (!groups || !groups.length) {
      this.setData({ currentGroup: null, currentGroupId: '' });
      return;
    }

    var currentGroupId = this.data.currentGroupId || wx.getStorageSync('currentGroupId') || '';
    var currentGroup = null;
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].groupId === currentGroupId) {
        currentGroup = groups[i];
        break;
      }
    }
    if (!currentGroup) currentGroup = groups[0];

    currentGroupId = currentGroup.groupId;
    wx.setStorageSync('currentGroupId', currentGroupId);
    this.setData({ currentGroupId: currentGroupId, currentGroup: currentGroup });
  },

  loadGroups(options) {
    if (this._loadingGroups) {
      if (options && options.forceRefresh) this._pendingGroupsRefresh = true;
      return;
    }
    this._loadingGroups = true;

    var opts = options || {};
    var forceRefresh = !!opts.forceRefresh;
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;

    // 1. 缓存优先
    if (preferCache) {
      var cacheResult = groupCache.getGroupListCache();
      if (cacheResult.hit && cacheResult.data) {
        if (!this.data.groups || !this.data.groups.length) {
          this.setData({ groups: cacheResult.data, loading: false });
          this.syncCurrentGroup(cacheResult.data);
        }
        if (!cacheResult.expired && !forceRefresh) {
          this._loadingGroups = false;
          return;
        }
      } else if (!cacheResult.hit) {
        if (showLoading) {
          this.setData({ loading: true });
        }
      }
    }

    if (!preferCache && showLoading) {
      this.setData({ loading: true });
    }

    // 请求发出前 consume dirty
    if (forceRefresh) groupCache.consumeGroupListDirty();

    callApi('groupService', { action: 'listMyGroups' })
      .then(function(res) {
        if (res.result && res.result.ok) {
          var groups = res.result.groups || [];
          groupCache.setGroupListCache(groups);
          self.setData({ groups: groups, loading: false, error: '' });
          self.syncCurrentGroup(groups);
        } else if (!self.data.groups || !self.data.groups.length) {
          self.setData({ loading: false, error: (res.result && res.result.message) || '加载失败，请重试' });
        }
      }, function() {
        if (!self.data.groups || !self.data.groups.length) {
          self.setData({ loading: false, error: '网络请求失败，请检查网络后重试' });
          wx.showToast({ title: '加载失败', icon: 'none' });
        }
      })
      .finally(function() {
        self._loadingGroups = false;
        wx.stopPullDownRefresh();
        // 请求完成后检查是否有 pending refresh
        if (self._pendingGroupsRefresh) {
          self._pendingGroupsRefresh = false;
          self.loadGroups({ forceRefresh: true, preferCache: false, showLoading: false });
        }
      });
  },

  onSwitchGroup() {
    var groups = this.data.groups;
    var currentGroupId = this.data.currentGroupId;
    if (!groups || groups.length <= 1) return;

    var itemList = groups.map(function(item) {
      return item.name + ' · ' + (item.myRole === 'leader' ? '首领' : item.myRole === 'deputy' ? '副首领' : '成员');
    });

    var self = this;
    wx.showActionSheet({
      itemList: itemList,
      alertText: '切换当前部落组',
      success: function(res) {
        var selectedGroup = groups[res.tapIndex];
        if (!selectedGroup || selectedGroup.groupId === currentGroupId) return;

        wx.setStorageSync('currentGroupId', selectedGroup.groupId);
        self.setData({
          currentGroupId: selectedGroup.groupId,
          currentGroup: selectedGroup
        });
        wx.showToast({ title: '已切换', icon: 'success' });
      }
    });
  },

  onLeagueActionTap(e) {
    var url = e.currentTarget.dataset.url;
    var disabled = e.currentTarget.dataset.disabled;
    if (disabled || !url) {
      wx.showToast({ title: '功能不可用', icon: 'none' });
      return;
    }
    var groupId = this.data.currentGroupId || (this.data.groups && this.data.groups.length > 0 ? this.data.groups[0].groupId : '');
    if (!groupId) {
      wx.showToast({ title: '当前未加入任何部落组', icon: 'none' });
      return;
    }

    // "我要报名"入口：先查询是否有 open 联赛，有则带 eventId 跳转
    if (url.indexOf('/pages/league/signup/signup') !== -1) {
      if (this._checkingLeagueSignup) return;
      this._checkingLeagueSignup = true;

      var self = this;
      leagueDomain.getOpenEvent(groupId, { preferCache: true })
        .then(function(res) {
          var result = (res && res.data) || {};
          var evt = result.event || (result._id ? result : null);
          if (evt && evt._id) {
            wx.navigateTo({
              url: '/pages/league/signup/signup?groupId=' + groupId + '&eventId=' + evt._id
            });
          } else {
            wx.showToast({ title: '当前部落组还没有开启联赛报名', icon: 'none' });
          }
        }, function() {
          wx.showToast({ title: '读取报名入口失败', icon: 'none' });
        })
        .finally(function() {
          self._checkingLeagueSignup = false;
        });
      return;
    }

    wx.navigateTo({ url: url + '?groupId=' + groupId });
  },

  goToDetail(e) {
    var groupId = e.currentTarget.dataset.id;
    if (groupId) {
      wx.setStorageSync('currentGroupId', groupId);
      var currentGroup = null;
      var groups = this.data.groups || [];
      for (var i = 0; i < groups.length; i++) {
        if (groups[i].groupId === groupId) {
          currentGroup = groups[i];
          break;
        }
      }
      this.setData({ currentGroupId: groupId, currentGroup: currentGroup });
    }
    wx.navigateTo({ url: '/pages/group/detail/detail?groupId=' + groupId });
  },

  onCreateGroup() {
    this.goToCreate();
  },

  goToCreate() {
    wx.navigateTo({ url: '/pages/group/edit/edit' });
  },

  onRetry() {
    this.setData({ error: '', loading: true });
    this.loadGroups({ forceRefresh: true, preferCache: false, showLoading: true });
  },

  goSearchGroup() {
    wx.navigateTo({ url: '/pages/group/search/search' });
  }
});
