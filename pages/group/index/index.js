Page({
  data: {
    currentGroupId: '',
    currentGroup: null,
    primaryLeagueActions: [
      { title: '开启联赛', iconText: '开', desc: '首领/副首领设置本月联赛', url: '/pages/league/setup/setup' },
      { title: '我要报名', iconText: '报', desc: '填写本期联赛报名信息', url: '/pages/league/signup/signup' }
    ],
    secondaryLeagueActions: [
      { title: '报名名单', iconText: '名', desc: '查看已报名成员', url: '/pages/league/manage/signups' },
      { title: '分配人员', iconText: '阵', desc: '按联赛种类分配部落', url: '/pages/league/roster/roster', disabled: false, status: '' }
    ],
    loading: true,
    groups: []
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    this.setData({ currentGroupId: wx.getStorageSync('currentGroupId') || '' });
    this.loadGroups();
  },

  getRoleText(role) {
    return role === 'leader' ? '首领' : role === 'deputy' ? '副首领' : '成员';
  },

  syncCurrentGroup(groups = []) {
    if (!groups.length) {
      this.setData({ currentGroup: null, currentGroupId: '' });
      return;
    }

    let currentGroupId = this.data.currentGroupId || wx.getStorageSync('currentGroupId') || '';
    let currentGroup = groups.find(item => item.groupId === currentGroupId) || groups[0];

    currentGroupId = currentGroup.groupId;
    wx.setStorageSync('currentGroupId', currentGroupId);
    this.setData({
      currentGroupId,
      currentGroup
    });
  },

  onLeagueActionTap(e) {
    const { url, disabled } = e.currentTarget.dataset;
    if (disabled) {
      wx.showToast({ title: '暂未开放', icon: 'none' });
      return;
    }
    const groupId = this.data.currentGroupId || (this.data.groups && this.data.groups.length > 0 ? this.data.groups[0].groupId : '');
    if (!groupId) {
      wx.showToast({ title: '当前未加入任何部落组', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: url + '?groupId=' + groupId });
  },

  loadGroups() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const groups = res.result.groups || [];
          this.setData({ groups, loading: false });
          this.syncCurrentGroup(groups);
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

  onSwitchGroup() {
    const { groups, currentGroupId } = this.data;
    if (!groups || groups.length <= 1) return;

    const itemList = groups.map(item => `${item.name} · ${this.getRoleText(item.myRole)}`);

    wx.showActionSheet({
      itemList,
      alertText: '切换当前部落组',
      success: (res) => {
        const selectedGroup = groups[res.tapIndex];
        if (!selectedGroup || selectedGroup.groupId === currentGroupId) return;

        wx.setStorageSync('currentGroupId', selectedGroup.groupId);
        this.setData({
          currentGroupId: selectedGroup.groupId,
          currentGroup: selectedGroup
        });
        wx.showToast({ title: '已切换', icon: 'success' });
      }
    });
  },

  goToDetail(e) {
    const groupId = e.currentTarget.dataset.id;
    if (groupId) {
      wx.setStorageSync('currentGroupId', groupId);
      const currentGroup = (this.data.groups || []).find(item => item.groupId === groupId) || null;
      this.setData({ currentGroupId: groupId, currentGroup });
    }
    wx.navigateTo({ url: '/pages/group/detail/detail?groupId=' + groupId });
  },

  goToCreate() {
    wx.navigateTo({ url: '/pages/group/edit/edit' });
  },

  goSearchGroup() {
    wx.navigateTo({ url: '/pages/group/search/search' });
  }
});
