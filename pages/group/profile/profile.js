var groupCache = require('../../../utils/groupCache');

Page({
  data: {
    groupId: '',
    loading: true,
    displayName: '',
    avatarUrl: '',
    playerTag: '',
    playerName: '',
    saving: false
  },

  _loadingProfile: false,
  _loadedOnce: false,

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
      this.loadMyProfile({ preferCache: true, showLoading: true });
    }
  },

  onShow() {
    if (this.data.groupId && !this._loadedOnce) {
      this.loadMyProfile({ preferCache: true, showLoading: true });
    }
  },

  loadMyProfile(options) {
    if (this._loadingProfile) return;
    this._loadingProfile = true;

    var opts = options || {};
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;
    var groupId = this.data.groupId;

    // 尝试从 members cache 中读取当前用户的 profile
    if (preferCache) {
      var membersCache = groupCache.getGroupMembersCache(groupId);
      if (membersCache.hit && membersCache.data) {
        self._applyProfileFromCache(membersCache.data);
        self._loadingProfile = false;
        return;
      }
      // 也尝试从 detail cache 中读取
      var detailCache = groupCache.getGroupDetailCache(groupId);
      if (detailCache.hit && detailCache.data) {
        self._applyProfileFromCache(detailCache.data);
        self._loadingProfile = false;
        return;
      }
    }

    if (showLoading) {
      this.setData({ loading: true });
    }

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: groupId },
      success: function(res) {
        if (res.result && res.result.ok) {
          self.setData({ loading: false });
          self._loadedOnce = true;
        } else {
          self.setData({ loading: false });
        }
      },
      fail: function() {
        self.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      },
      complete: function() {
        self._loadingProfile = false;
      }
    });
  },

  _applyProfileFromCache(cacheData) {
    // cacheData 可能是 detail cache 或 members cache 格式
    // 两者都有 members 数组，从中找到当前用户
    var members = cacheData.members || [];
    // 没有 openId 信息，无法精确匹配当前用户，只做基础展示
    // 实际的 displayName/playerTag 等字段需要从服务端获取
    this.setData({ loading: false });
    this._loadedOnce = true;
  },

  onDisplayNameInput(e) { this.setData({ displayName: e.detail.value }); },
  onPlayerTagInput(e) { this.setData({ playerTag: e.detail.value }); },

  save() {
    var self = this;
    var groupId = this.data.groupId;
    var displayName = this.data.displayName;
    var avatarUrl = this.data.avatarUrl;
    var playerTag = this.data.playerTag;
    this.setData({ saving: true });

    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'updateMyGroupProfile',
        groupId: groupId,
        displayName: displayName.trim(),
        avatarUrl: avatarUrl,
        playerTag: playerTag.trim()
      },
      success: function(res) {
        if (res.result && res.result.ok) {
          // 保存成功：完整失效相关缓存
          groupCache.removeGroupMembersCache(groupId);
          groupCache.removeGroupDetailCache(groupId);
          groupCache.removeGroupListCache();
          groupCache.markGroupMembersDirty(groupId);
          groupCache.markGroupDetailDirty(groupId);
          groupCache.markGroupListDirty();
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(function() { wx.navigateBack(); }, 600);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '保存失败', icon: 'none' });
        }
      },
      fail: function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: function() {
        self.setData({ saving: false });
      }
    });
  }
});
