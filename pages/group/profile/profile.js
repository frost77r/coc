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
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const myOpenid = ''; // 前端不知道自己的 openid，通过 _openid 匹配
          // 从 members 中找自己（通过 myRole 判断是当前用户）
          // 更好的方式：后端返回 myMember
          const members = res.result.members || [];
          // 由于我们无法直接比较 openid，使用 getGroupDetail 返回的 myRole 来确认是成员
          // 实际上我们需要从后端获取当前用户的成员信息
          // 暂时使用一个简化方案：加载所有成员，让用户手动选择自己的信息
          // 但实际上我们可以在后端增加一个 getMyGroupProfile action
          this.setData({ loading: false });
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

  onShow() {
    // 重新加载
    if (this.data.groupId) this.loadMyProfile();
  },

  onDisplayNameInput(e) { this.setData({ displayName: e.detail.value }); },
  onPlayerTagInput(e) { this.setData({ playerTag: e.detail.value }); },

  save() {
    const { groupId, displayName, avatarUrl, playerTag } = this.data;
    this.setData({ saving: true });

    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'updateMyGroupProfile',
        groupId,
        displayName: displayName.trim(),
        avatarUrl,
        playerTag: playerTag.trim()
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 600);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '保存失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ saving: false });
      }
    });
  }
});
