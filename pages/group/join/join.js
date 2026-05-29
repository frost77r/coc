Page({
  data: {
    groupId: '',
    token: '',
    loading: true,
    error: '',
    groupName: '',
    inviteRole: 'member',
    inviteRoleText: '成员',
    alreadyJoined: false,
    // 表单
    displayName: '',
    avatarUrl: '',
    playerTag: '',
    submitting: false,
    // 结果
    joined: false
  },

  onLoad(options) {
    if (options.groupId && options.token) {
      this.setData({ groupId: options.groupId, token: options.token });
      this.loadInviteInfo();
    } else {
      this.setData({ loading: false, error: '邀请链接无效' });
    }
  },

  loadInviteInfo() {
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getInviteInfo', groupId: this.data.groupId, token: this.data.token },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({
            groupName: res.result.groupName,
            inviteRole: res.result.inviteRole,
            inviteRoleText: res.result.inviteRoleText,
            alreadyJoined: res.result.alreadyJoined,
            loading: false
          });
          if (res.result.alreadyJoined) {
            this.setData({ joined: true });
          }
        } else {
          this.setData({ loading: false, error: (res.result && res.result.message) || '邀请无效' });
        }
      },
      fail: () => {
        this.setData({ loading: false, error: '网络请求失败' });
      }
    });
  },

  onDisplayNameInput(e) { this.setData({ displayName: e.detail.value }); },
  onPlayerTagInput(e) { this.setData({ playerTag: e.detail.value }); },

  doJoin() {
    const { groupId, token, displayName, avatarUrl, playerTag } = this.data;
    if (!displayName.trim()) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'acceptGroupInvite',
        groupId, token,
        profileNickName: displayName.trim(),
        profileAvatarUrl: avatarUrl,
        playerTag: playerTag.trim()
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ joined: true });
          wx.showToast({ title: '加入成功', icon: 'success' });
          setTimeout(() => {
            wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + groupId });
          }, 800);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '加入失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ submitting: false });
      }
    });
  },

  goToDetail() {
    wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + this.data.groupId });
  }
});
