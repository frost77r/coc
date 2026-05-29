Page({
  data: {
    groupId: '',
    groupName: '',
    loading: true,
    myRole: '',
    members: [],
    isAdmin: false,
    // 邀请
    showInvitePanel: false,
    inviteRole: 'member',
    inviteLoading: false,
    // 旧方式添加
    showAddPanel: false,
    addPlayerTag: '',
    addRole: 'member',
    adding: false
  },

  onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
  },

  onShow() {
    if (this.data.groupId) this.loadMembers();
  },

  loadMembers() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { group, myRole, members } = res.result;
          const roleTextMap = { leader: '首领', deputy: '副手', member: '成员' };
          const isAdmin = myRole === 'leader' || myRole === 'deputy';

          this.setData({
            groupName: group ? group.name : '',
            myRole,
            isAdmin,
            members: (members || []).map(m => ({
              ...m,
              roleText: roleTextMap[m.role] || m.role,
              displayName: m.displayName || m.nickName || m.playerName || '',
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
    return false;
  },

  canRemove(myRole, targetRole) {
    if (targetRole === 'leader') return false;
    if (myRole === 'leader') return true;
    if (myRole === 'deputy') return targetRole === 'member';
    return false;
  },

  // ========== 邀请成员 ==========

  openMemberActionSheet() {
    const items = this.data.myRole === 'leader'
      ? ['邀请成员', '邀请副手', '通过标签添加']
      : ['邀请成员', '通过标签添加'];

    wx.showActionSheet({
      itemList: items,
      success: (res) => {
        const text = items[res.tapIndex];
        if (text === '邀请成员') {
          this.setData({ inviteRole: 'member' });
          this.openInvitePanel();
        }
        if (text === '邀请副手') {
          this.setData({ inviteRole: 'deputy' });
          this.openInvitePanel();
        }
        if (text === '通过标签添加') this.openAddPanel();
      }
    });
  },

  openInvitePanel() {
    this.setData({ showInvitePanel: true, inviteRole: this.data.inviteRole || 'member' });
  },

  closeInvitePanel() {
    if (this.data.inviteLoading) return;
    this.setData({ showInvitePanel: false });
  },

  onInviteRoleChange(e) {
    this.setData({ inviteRole: e.currentTarget.dataset.role });
  },

  doInvite() {
    const { inviteRole, groupId } = this.data;
    this.setData({ inviteLoading: true });

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'createGroupInvite', groupId, role: inviteRole },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { path, groupName } = res.result;
          this.setData({ showInvitePanel: false });
          // 触发分享
          this._invitePath = path;
          this._inviteGroupName = groupName;
          wx.showModal({
            title: '邀请已生成',
            content: '点击确定后将通过小程序分享发送邀请。对方打开分享链接即可加入部落组。',
            confirmText: '分享',
            success: (modalRes) => {
              if (modalRes.confirm) {
                // 使用转发分享
                wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage'] });
              }
            }
          });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '生成邀请失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ inviteLoading: false });
      }
    });
  },

  copyInviteLink() {
    if (!this._invitePath) return;
    wx.setClipboardData({
      data: this._invitePath,
      success: () => wx.showToast({ title: '链接已复制', icon: 'success' })
    });
  },

  onShareAppMessage() {
    const path = this._invitePath || `/pages/group/join/join?groupId=${this.data.groupId}`;
    const title = this._inviteGroupName
      ? `邀请你加入「${this._inviteGroupName}」`
      : '邀请你加入部落组';
    return { title, path };
  },

  // ========== 旧方式添加 ==========

  openAddPanel() {
    this.setData({ showAddPanel: true, addPlayerTag: '', addRole: 'member' });
  },

  closeAddPanel() {
    if (this.data.adding) return;
    this.setData({ showAddPanel: false });
  },

  noop() {},

  onAddPlayerTagInput(e) { this.setData({ addPlayerTag: e.detail.value }); },
  onAddRoleChange(e) { this.setData({ addRole: e.currentTarget.dataset.role }); },

  doAddMember() {
    const { addPlayerTag, addRole, groupId } = this.data;
    if (!addPlayerTag.trim()) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }

    this.setData({ adding: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'addGroupMember', groupId, playerTag: addPlayerTag.trim(), role: addRole },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          this.setData({ showAddPanel: false, addPlayerTag: '' });
          setTimeout(() => this.loadMembers(), 300);
        } else {
          const msg = (res.result && res.result.message) || '添加失败';
          wx.showModal({ title: '添加失败', content: msg, showCancel: false });
        }
      },
      fail: () => {
        wx.showModal({ title: '添加失败', content: '网络请求失败', showCancel: false });
      },
      complete: () => {
        this.setData({ adding: false });
      }
    });
  },

  // ========== 修改角色 / 转让 / 移除 ==========

  changeRole(e) {
    const { id, role } = e.currentTarget.dataset;
    const { myRole, groupId } = this.data;
    const options = [];
    if (myRole === 'leader') {
      if (role !== 'deputy') options.push({ value: 'deputy', label: '设为副手' });
      if (role !== 'member') options.push({ value: 'member', label: '设为成员' });
    }
    if (options.length === 0) return;

    wx.showActionSheet({
      itemList: options.map(o => o.label),
      success: (res) => {
        const selected = options[res.tapIndex];
        wx.cloud.callFunction({
          name: 'groupService',
          data: { action: 'updateMemberRole', groupId, memberId: id, role: selected.value },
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

  transferLeader(e) {
    const memberId = e.currentTarget.dataset.id;
    const { groupId } = this.data;
    wx.showModal({
      title: '转让首领', content: '转让后你将变为副手，对方变为首领。确定转让？',
      confirmText: '转让', confirmColor: '#EF4444',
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

  removeMember(e) {
    const memberId = e.currentTarget.dataset.id;
    const { groupId } = this.data;
    wx.showModal({
      title: '移除成员', content: '确定移除该成员？',
      confirmText: '移除', confirmColor: '#EF4444',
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
  },

  goToProfile() {
    wx.navigateTo({ url: '/pages/group/profile/profile?groupId=' + this.data.groupId });
  }
});
