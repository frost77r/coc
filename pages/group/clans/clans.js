Page({
  data: {
    groupId: '',
    loading: true,
    myRole: '',
    clans: [],
    isAdmin: false,
    // 添加部落
    showAddPanel: false,
    addClanTag: '',
    addClanType: 'branch',
    adding: false
  },

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
    }
  },

  onShow() {
    if (this.data.groupId) {
      this.loadClans();
    }
  },

  loadClans() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { myRole, clans } = res.result;
          const typeTextMap = { main: '总部', branch: '分部' };
          const isAdmin = myRole === 'leader' || myRole === 'deputy';

          this.setData({
            myRole,
            isAdmin,
            clans: (clans || []).map(c => ({ ...c, typeText: typeTextMap[c.type] || c.type })),
            loading: false
          });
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

  // 添加部落
  openAddPanel() {
    this.setData({ showAddPanel: true, addClanTag: '', addClanType: 'branch' });
  },

  closeAddPanel() {
    this.setData({ showAddPanel: false });
  },

  onAddClanTagInput(e) {
    this.setData({ addClanTag: e.detail.value });
  },

  onAddClanTypeChange(e) {
    this.setData({ addClanType: e.currentTarget.dataset.type });
  },

  doAddClan() {
    const { addClanTag, addClanType, groupId } = this.data;
    if (!addClanTag.trim()) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }

    this.setData({ adding: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'addGroupClan',
        groupId,
        clanTag: addClanTag.trim(),
        type: addClanType
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          this.setData({ showAddPanel: false });
          this.loadClans();
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '添加失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ adding: false });
      }
    });
  },

  // 修改类型
  changeType(e) {
    const { id, type } = e.currentTarget.dataset;
    const { groupId } = this.data;

    const options = [];
    if (type !== 'main') options.push({ value: 'main', label: '设为总部' });
    if (type !== 'branch') options.push({ value: 'branch', label: '设为分部' });

    if (options.length === 0) return;

    wx.showActionSheet({
      itemList: options.map(o => o.label),
      success: (res) => {
        const selected = options[res.tapIndex];
        wx.cloud.callFunction({
          name: 'groupService',
          data: {
            action: 'updateGroupClanType',
            groupId,
            groupClanId: id,
            type: selected.value
          },
          success: (r) => {
            if (r.result && r.result.ok) {
              wx.showToast({ title: '已更新', icon: 'success' });
              this.loadClans();
            } else {
              wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
            }
          }
        });
      }
    });
  },

  // 移除部落
  removeClan(e) {
    const clanId = e.currentTarget.dataset.id;
    const { groupId } = this.data;

    wx.showModal({
      title: '移除部落',
      content: '确定移除该部落？',
      confirmText: '移除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'removeGroupClan', groupId, groupClanId: clanId },
            success: (r) => {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已移除', icon: 'success' });
                this.loadClans();
              } else {
                wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
              }
            }
          });
        }
      }
    });
  }
});
