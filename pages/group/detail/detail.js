Page({
  data: {
    groupId: '',
    loading: true,
    group: null,
    myRole: '',
    members: [],
    clans: [],
    isAdmin: false,
    pendingRequestCount: 0,
    leavingGroup: false
  },

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
      // 进入部落组详情时设为当前部落组
      wx.setStorageSync('currentGroupId', options.groupId);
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
          this.setData({ 'group.joinApprovalRequired': !required });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
        this.setData({ 'group.joinApprovalRequired': !required });
      }
    });
  },

  onLeaveGroup() {
    const isLeader = this.data.myRole === 'leader';
    const memberCount = (this.data.members || []).length;

    if (isLeader && memberCount > 1) {
      wx.showModal({
        title: '无法退出',
        content: '你是首领，当前部落组还有其他成员。请先转让首领或移除其他成员后再退出。',
        showCancel: false
      });
      return;
    }

    let content = '退出后将无法查看该部落组数据和报名入口，确定退出吗？';
    if (isLeader && memberCount <= 1) {
      content = '你是该部落组唯一成员，退出后该部落组将被停用，确定退出吗？';
    }

    wx.showModal({
      title: '确认退出部落组',
      content,
      confirmText: '退出',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) this.doLeaveGroup();
      }
    });
  },

  doLeaveGroup() {
    if (this.data.leavingGroup) return;
    this.setData({ leavingGroup: true });

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'leaveGroup', groupId: this.data.groupId },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok) {
          wx.showModal({ title: '退出失败', content: result.message || '请稍后重试', showCancel: false });
          return;
        }
        wx.showToast({ title: result.groupDisabled ? '已退出并停用' : '已退出', icon: 'success' });
        // 清除当前部落组缓存
        const cachedGroupId = wx.getStorageSync('currentGroupId');
        if (cachedGroupId === this.data.groupId) {
          wx.removeStorageSync('currentGroupId');
        }
        setTimeout(() => {
          wx.redirectTo({ url: '/pages/group/index/index' });
        }, 500);
      },
      fail: () => {
        wx.showModal({ title: '退出失败', content: '网络异常，请稍后重试', showCancel: false });
      },
      complete: () => {
        this.setData({ leavingGroup: false });
      }
    });
  }
});
