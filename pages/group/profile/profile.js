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

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
      this.loadMyProfile();
    }
  },

  loadMyProfile() {
    this.setData({ loading: true });
    var self = this;
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: function(res) {
        if (res.result && res.result.ok) {
          self.setData({ loading: false });
        } else {
          self.setData({ loading: false });
        }
      },
      fail: function() {
        self.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      }
    });
  },

  onShow() {
    if (this.data.groupId) this.loadMyProfile();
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
          // 保存成功：失效 members 和 detail 缓存
          groupCache.removeGroupMembersCache(groupId);
          groupCache.removeGroupDetailCache(groupId);
          groupCache.markGroupMembersDirty(groupId);
          groupCache.markGroupDetailDirty(groupId);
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
