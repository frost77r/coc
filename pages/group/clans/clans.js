Page({
  data: {
    groupId: '',
    loading: true,
    myRole: '',
    clans: [],
    isAdmin: false,
    showAddPanel: false,
    addClanTag: '',
    addClanType: 'branch',
    adding: false,
    myClans: [],
    loadingMyClans: false
  },

  onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
  },

  onShow() {
    if (this.data.groupId) this.loadClans();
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
          const list = (clans || []).map(c => ({ ...c, typeText: typeTextMap[c.type] || c.type }));
          console.log('[部落组] 部落列表:', list);
          this.setData({ myRole, isAdmin, clans: list, loading: false });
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

  openAddPanel() {
    this.setData({ showAddPanel: true, addClanTag: '', addClanType: 'branch', myClans: [] });
    this.loadMyClans();
  },

  loadMyClans() {
    this.setData({ loadingMyClans: true });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (res.result && res.result.ok) {
          // 过滤掉已经在大名单里的部落
          const existingTags = this.data.clans.map(c => c.clanTag);
          const list = (res.result.clans || []).filter(c => !existingTags.includes(c.clanTag));
          this.setData({ myClans: list });
        }
      },
      complete: () => {
        this.setData({ loadingMyClans: false });
      }
    });
  },

  selectMyClan(e) {
    const { tag } = e.currentTarget.dataset;
    this.setData({ addClanTag: tag });
  },

  closeAddPanel() {
    if (this.data.adding) return;
    this.setData({ showAddPanel: false });
  },

  noop() {},

  onAddClanTagInput(e) { this.setData({ addClanTag: e.detail.value }); },

  onAddClanTypeChange(e) { this.setData({ addClanType: e.currentTarget.dataset.type }); },

  doAddClan() {
    const { addClanTag, addClanType, groupId } = this.data;
    if (!addClanTag.trim()) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }

    this.setData({ adding: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'addGroupClan', groupId, clanTag: addClanTag.trim(), type: addClanType },
      success: (res) => {
        console.log('[部落组] 添加部落返回:', res.result);
        if (res.result && res.result.ok) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          this.setData({ showAddPanel: false, addClanTag: '' });
          setTimeout(() => this.loadClans(), 300);
        } else {
          const msg = (res.result && res.result.message) || '添加失败';
          wx.showModal({ title: '添加失败', content: msg, showCancel: false });
        }
      },
      fail: () => {
        wx.showModal({ title: '添加失败', content: '网络请求失败，请检查网络后重试', showCancel: false });
      },
      complete: () => {
        this.setData({ adding: false });
      }
    });
  },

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
          data: { action: 'updateGroupClanType', groupId, groupClanId: id, type: selected.value },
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

  removeClan(e) {
    const clanId = e.currentTarget.dataset.id;
    const { groupId } = this.data;
    wx.showModal({
      title: '移除部落', content: '确定移除该部落？',
      confirmText: '移除', confirmColor: '#EF4444',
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
