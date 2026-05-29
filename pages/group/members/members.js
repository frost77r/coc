Page({
  data: {
    groupId: '',
    loading: true,
    myRole: '',
    members: [],
    isAdmin: false,
    // 添加成员
    showAddPanel: false,
    addPlayerTag: '',
    addRole: 'member',
    adding: false
  },

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
    }
  },

  onShow() {
    if (this.data.groupId) {
      this.loadMembers();
    }
  },

  loadMembers() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { myRole, members } = res.result;
          const roleTextMap = { leader: '首领', deputy: '副手', member: '成员' };
          const isAdmin = myRole === 'leader' || myRole === 'deputy';

          this.setData({
            myRole,
            isAdmin,
            members: (members || []).map(m => ({
              ...m,
              roleText: roleTextMap[m.role] || m.role,
              canEdit: this.canEditRole(myRole, m.role),
              canRemove: this.canRemove(myRole, m.role)
            })),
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

  canEditRole(myRole, targetRole) {
    if (myRole === 'leader') return targetRole !== 'leader';
    if (myRole === 'deputy') return targetRole === 'member';
    return false;
  },

  canRemove(myRole, targetRole) {
    if (targetRole === 'leader') return false;
    if (myRole === 'leader') return true;
    if (myRole === 'deputy') return targetRole === 'member';
    return false;
  },

  // 添加成员
  openAddPanel() {
    this.setData({ showAddPanel: true, addPlayerTag: '', addRole: 'member' });
  },

  closeAddPanel() {
    this.setData({ showAddPanel: false });
  },

  onAddPlayerTagInput(e) {
    this.setData({ addPlayerTag: e.detail.value });
  },

  onAddRoleChange(e) {
    this.setData({ addRole: e.currentTarget.dataset.role });
  },

  doAddMember() {
    const { addPlayerTag, addRole, groupId } = this.data;
    if (!addPlayerTag.trim()) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }

    this.setData({ adding: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'addGroupMember',
        groupId,
        playerTag: addPlayerTag.trim(),
        role: addRole
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          this.setData({ showAddPanel: false });
          this.loadMembers();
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

  // 修改角色
  changeRole(e) {
    const { id, role } = e.currentTarget.dataset;
    const { myRole, groupId } = this.data;

    const options = [];
    if (myRole === 'leader') {
      if (role !== 'deputy') options.push({ value: 'deputy', label: '设为副手' });
      if (role !== 'member') options.push({ value: 'member', label: '设为成员' });
    } else if (myRole === 'deputy' && role === 'member') {
      // deputy 不能改角色，只能移除
    }

    if (options.length === 0) return;

    wx.showActionSheet({
      itemList: options.map(o => o.label),
      success: (res) => {
        const selected = options[res.tapIndex];
        wx.cloud.callFunction({
          name: 'groupService',
          data: {
            action: 'updateMemberRole',
            groupId,
            memberId: id,
            role: selected.value
          },
          success: (r) => {
            if (r.result && r.result.ok) {
              wx.showToast({ title: '已更新', icon: 'success' });
              this.loadMembers();
            } else {
              wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
            }
          }
        });
      }
    });
  },

  // 转让首领
  transferLeader(e) {
    const memberId = e.currentTarget.dataset.id;
    const { groupId } = this.data;

    wx.showModal({
      title: '转让首领',
      content: '转让后你将变为副手，对方变为首领。确定转让？',
      confirmText: '转让',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'transferLeader', groupId, targetMemberId: memberId },
            success: (r) => {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '转让成功', icon: 'success' });
                this.loadMembers();
              } else {
                wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
              }
            }
          });
        }
      }
    });
  },

  // 移除成员
  removeMember(e) {
    const memberId = e.currentTarget.dataset.id;
    const { groupId } = this.data;

    wx.showModal({
      title: '移除成员',
      content: '确定移除该成员？',
      confirmText: '移除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'removeGroupMember', groupId, memberId },
            success: (r) => {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已移除', icon: 'success' });
                this.loadMembers();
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
