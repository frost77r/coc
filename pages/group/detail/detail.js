Page({
  data: {
    groupId: '',
    loading: true,
    group: null,
    myRole: '',
    members: [],
    clans: [],
    isAdmin: false,
    pendingRequestCount: 0
  },

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
    }
  },

  onShow() {
    if (this.data.groupId) {
      this.loadDetail();
    }
  },

  loadDetail() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { group, myRole, members, clans } = res.result;
          const isAdmin = myRole === 'leader' || myRole === 'deputy';
          const roleTextMap = { leader: '首领', deputy: '副手', member: '成员' };
          const typeTextMap = { main: '总部', branch: '分部' };

          this.setData({
            group,
            myRole,
            members: (members || []).map(m => ({
              ...m,
              roleText: roleTextMap[m.role] || m.role,
              displayName: m.displayName || m.nickName || m.playerName || ''
            })),
            clans: (clans || []).map(c => ({ ...c, typeText: typeTextMap[c.type] || c.type })),
            isAdmin,
            pendingRequestCount: res.result.pendingRequestCount || 0,
            loading: false
          });
        } else {
          this.setData({ loading: false });
          wx.showToast({ title: (res.result && res.result.message) || '加载失败', icon: 'none' });
        }
      },
      fail: () => {
        this.setData({ loading: false });
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  goToMembers() {
    wx.navigateTo({ url: '/pages/group/members/members?groupId=' + this.data.groupId });
  },

  goToClans() {
    wx.navigateTo({ url: '/pages/group/clans/clans?groupId=' + this.data.groupId });
  },

  goToEdit() {
    wx.navigateTo({ url: '/pages/group/edit/edit?groupId=' + this.data.groupId });
  },

  goToLeagueSetup() {
    wx.navigateTo({ url: '/pages/league/setup/setup?groupId=' + this.data.groupId });
  },

  goToProfile() {
    wx.navigateTo({ url: '/pages/group/profile/profile?groupId=' + this.data.groupId });
  },

  goToJoinRequests() {
    wx.navigateTo({ url: '/pages/group/requests/requests?groupId=' + this.data.groupId });
  },

  onJoinApprovalChange(e) {
    const required = e.detail.value;
    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'updateGroupJoinSettings',
        groupId: this.data.groupId,
        joinApprovalRequired: required
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ 'group.joinApprovalRequired': required });
          wx.showToast({ title: required ? '已开启审核' : '已关闭审核', icon: 'success' });
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
          // 回滚
          this.setData({ 'group.joinApprovalRequired': !required });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
        this.setData({ 'group.joinApprovalRequired': !required });
      }
    });
  }
});
