const { callApi } = require('../../../utils/api');
var groupCache = require('../../../utils/groupCache');

Page({
  data: {
    groupId: '',
    loading: true,
    error: '',
    requests: []
  },

  _loadingRequests: false,
  _pendingRequestsRefresh: false,
  _loadedOnce: false,

  onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
  },

  onShow() {
    if (!this.data.groupId) return;

    // peek 而非 consume
    var dirty = groupCache.peekGroupRequestsDirty(this.data.groupId);
    this.loadRequests({
      preferCache: true,
      forceRefresh: dirty,
      backgroundRefresh: true,
      showLoading: !(this.data.requests && this.data.requests.length)
    });
  },

  onPullDownRefresh() {
    this.loadRequests({ forceRefresh: true, preferCache: false, showLoading: false, source: 'pull' });
  },

  onRetry() {
    this._loadedOnce = false;
    this.setData({ loading: true, error: '' });
    this.loadRequests({ forceRefresh: true, preferCache: false, showLoading: true });
  },

  loadRequests(options) {
    if (this._loadingRequests) {
      if (options && options.forceRefresh) this._pendingRequestsRefresh = true;
      return;
    }
    this._loadingRequests = true;

    var opts = options || {};
    var forceRefresh = !!opts.forceRefresh;
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;
    var groupId = this.data.groupId;

    if (preferCache) {
      var cacheResult = groupCache.getGroupRequestsCache(groupId);
      if (cacheResult.hit && cacheResult.data) {
        if (!this._loadedOnce) {
          this.setData({ requests: cacheResult.data.requests || [], loading: false });
          this._loadedOnce = true;
        }
        if (!cacheResult.expired && !forceRefresh) {
          this._loadingRequests = false;
          return;
        }
      } else if (!cacheResult.hit && showLoading) {
        this.setData({ loading: true });
      }
    }

    if (!preferCache && showLoading) {
      this.setData({ loading: true });
    }

    // 请求发出前 consume dirty
    if (forceRefresh) groupCache.consumeGroupRequestsDirty(groupId);

    callApi('groupService', { action: 'listJoinRequests', groupId: groupId, status: 'pending' })
      .then(function(res) {
        if (res.result && res.result.ok) {
          var requests = res.result.requests || [];
          groupCache.setGroupRequestsCache(groupId, { requests: requests });
          self.setData({ requests: requests, loading: false, error: '' });
          self._loadedOnce = true;
        } else {
          if (!self._loadedOnce) {
            self.setData({ loading: false, error: (res.result && res.result.message) || '加载失败，请重试' });
          }
        }
      }, function() {
        if (!self._loadedOnce) {
          self.setData({ loading: false, error: '网络请求失败，请检查网络后重试' });
        }
      })
      .finally(function() {
        self._loadingRequests = false;
        wx.stopPullDownRefresh();
        // 请求完成后检查是否有 pending refresh
        if (self._pendingRequestsRefresh) {
          self._pendingRequestsRefresh = false;
          self.loadRequests({ forceRefresh: true, preferCache: false, showLoading: false });
        }
      });
  },

  handleRequest(e) {
    var self = this;
    var id = e.currentTarget.dataset.id;
    var action = e.currentTarget.dataset.action;
    var groupId = this.data.groupId;

    var actionText = action === 'approve' ? '同意' : '拒绝';
    wx.showModal({
      title: actionText + '申请',
      content: '确定' + actionText + '该申请？',
      confirmText: actionText,
      confirmColor: action === 'approve' ? '#6366F1' : '#EF4444',
      success: function(res) {
        if (res.confirm) {
          callApi('groupService', { action: 'handleJoinRequest', groupId: groupId, requestId: id, actionType: action })
            .then(function(r) {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已' + actionText, icon: 'success' });
                // 失效相关缓存
                groupCache.removeGroupRequestsCache(groupId);
                groupCache.removeGroupMembersCache(groupId);
                groupCache.removeGroupDetailCache(groupId);
                groupCache.removeGroupListCache();
                groupCache.markGroupRequestsDirty(groupId);
                groupCache.markGroupMembersDirty(groupId);
                groupCache.markGroupDetailDirty(groupId);
                groupCache.markGroupListDirty();
                self._loadedOnce = false;
                self.loadRequests({ forceRefresh: true, preferCache: false, showLoading: false });
              } else {
                wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
              }
            }, function() {
              wx.showToast({ title: '网络请求失败，请重试', icon: 'none' });
            });
        }
      }
    });
  }
});
