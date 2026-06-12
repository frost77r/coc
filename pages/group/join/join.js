var groupDomain = require('../../../utils/cache/domains/group');

Page({
  data: {
    groupId: '', token: '', loading: true, error: '',
    groupName: '', inviteRole: 'member', inviteRoleText: '成员', alreadyJoined: false,
    displayName: '', avatarUrl: '', playerTag: '',
    submitting: false, joined: false
  },

  onLoad: function(options) {
    if (options.groupId && options.token) {
      this.setData({ groupId: options.groupId, token: options.token });
      this.loadInviteInfo();
    } else {
      this.setData({ loading: false, error: '邀请链接无效' });
    }
  },

  loadInviteInfo: function() {
    var self = this;
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getInviteInfo', groupId: this.data.groupId, token: this.data.token },
      success: function(res) {
        if (res.result && res.result.ok) {
          self.setData({
            groupName: res.result.groupName,
            inviteRole: res.result.inviteRole,
            inviteRoleText: res.result.inviteRoleText,
            alreadyJoined: res.result.alreadyJoined,
            loading: false
          });
          if (res.result.alreadyJoined) {
            self.setData({ joined: true });
          }
        } else {
          self.setData({ loading: false, error: (res.result && res.result.message) || '邀请无效' });
        }
      },
      fail: function() {
        self.setData({ loading: false, error: '网络请求失败' });
      }
    });
  },

  onDisplayNameInput: function(e) { this.setData({ displayName: e.detail.value }); },
  onPlayerTagInput: function(e) { this.setData({ playerTag: e.detail.value }); },

  doJoin: function() {
    var self = this;
    var groupId = this.data.groupId;
    var token = this.data.token;
    var displayName = this.data.displayName;
    var avatarUrl = this.data.avatarUrl;
    var playerTag = this.data.playerTag;

    if (!displayName.trim()) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'acceptGroupInvite',
        groupId: groupId, token: token,
        profileNickName: displayName.trim(),
        profileAvatarUrl: avatarUrl,
        playerTag: playerTag.trim()
      },
      success: function(res) {
        if (res.result && res.result.ok) {
          // 加入成功后失效联盟列表缓存
          groupDomain.invalidateList();
          groupDomain.invalidateGroup(groupId);

          self.setData({ joined: true });
          wx.showToast({ title: '加入成功', icon: 'success' });
          setTimeout(function() {
            wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + groupId });
          }, 800);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '加入失败', icon: 'none' });
        }
      },
      fail: function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: function() {
        self.setData({ submitting: false });
      }
    });
  },

  goToDetail: function() {
    wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + this.data.groupId });
  }
});
