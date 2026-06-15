var groupCache = require('../../../utils/groupCache');

var ROLE_TEXT_MAP = { leader: '首领', deputy: '副手', member: '成员' };

Page({
  data: {
    groupId: '',
    groupName: '',
    loading: true,
    myRole: '',
    members: [],
    isAdmin: false,
    showInvitePanel: false,
    inviteRole: 'member',
    inviteLoading: false,
    showAddPanel: false,
    addPlayerTag: '',
    addRole: 'member',
    adding: false
  },

  _loadingMembers: false,
  _pendingMembersRefresh: false,
  _loadedOnce: false,

  onLoad(options) {
    if (options.groupId) this.setData({ groupId: options.groupId });
  },

  onShow() {
    if (!this.data.groupId) return;

    // peek 而非 consume
    var dirty = groupCache.peekGroupMembersDirty(this.data.groupId);
    this.loadMembers({
      preferCache: true,
      forceRefresh: dirty,
      backgroundRefresh: true,
      showLoading: !(this.data.members && this.data.members.length)
    });
  },

  onPullDownRefresh() {
    this.loadMembers({ forceRefresh: true, preferCache: false, showLoading: false, source: 'pull' });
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

  normalizeMembers(members, myRole) {
    var self = this;
    return (members || []).map(function(m) {
      var displayName = m.displayName || m.nickName || m.wxNickName || m.playerName || m.playerTag || '成员';
      var avatarUrl = m.avatarUrl || m.wxAvatarUrl || '';
      return Object.assign({}, m, {
        roleText: ROLE_TEXT_MAP[m.role] || m.role,
        displayName: displayName,
        avatarUrl: avatarUrl,
        canEdit: self.canEditRole(myRole, m.role),
        canRemove: self.canRemove(myRole, m.role)
      });
    });
  },

  loadMembers(options) {
    if (this._loadingMembers) {
      if (options && options.forceRefresh) this._pendingMembersRefresh = true;
      return;
    }
    this._loadingMembers = true;

    var opts = options || {};
    var forceRefresh = !!opts.forceRefresh;
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;
    var groupId = this.data.groupId;

    // 1. 缓存优先：先读 members cache，再尝试从 detail cache 提取
    if (preferCache) {
      var cacheResult = groupCache.getGroupMembersCache(groupId);
      if (!cacheResult.hit || !cacheResult.data) {
        // 尝试从 detail cache 提取，保留 detail cache 的 expired 状态
        var detailCache = groupCache.getGroupDetailCache(groupId);
        if (detailCache.hit && detailCache.data) {
          cacheResult = {
            hit: true,
            expired: detailCache.expired,
            data: {
              groupName: detailCache.data.group ? detailCache.data.group.name : '',
              myRole: detailCache.data.myRole,
              isAdmin: detailCache.data.isAdmin,
              members: detailCache.data.members
            }
          };
        }
      }

      if (cacheResult.hit && cacheResult.data) {
        if (!this._loadedOnce) {
          var d = cacheResult.data;
          this.setData({
            groupName: d.groupName || '',
            myRole: d.myRole || '',
            isAdmin: d.isAdmin || false,
            members: this.normalizeMembers(d.members, d.myRole),
            loading: false
          });
          this._loadedOnce = true;
        }
        if (!cacheResult.expired && !forceRefresh) {
          this._loadingMembers = false;
          return;
        }
      } else if (!cacheResult.hit && showLoading) {
        this.setData({ loading: true });
      }
    }

    if (!preferCache && showLoading) {
      this.setData({ loading: true });
    }

    // 请求发出前 consume dirty
    if (forceRefresh) groupCache.consumeGroupMembersDirty(groupId);

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: groupId },
      success: function(res) {
        if (res.result && res.result.ok) {
          var group = res.result.group;
          var myRole = res.result.myRole;
          var members = res.result.members || [];
          var isAdmin = myRole === 'leader' || myRole === 'deputy';
          var normalizedMembers = self.normalizeMembers(members, myRole);

          var cacheData = {
            groupName: group ? group.name : '',
            myRole: myRole,
            isAdmin: isAdmin,
            members: normalizedMembers
          };
          groupCache.setGroupMembersCache(groupId, cacheData);
          // 同步更新 detail cache 中的 members，避免不一致
          var detailCache = groupCache.getGroupDetailCache(groupId);
          if (detailCache.hit && detailCache.data) {
            var updated = Object.assign({}, detailCache.data, { members: normalizedMembers, myRole: myRole, isAdmin: isAdmin });
            groupCache.setGroupDetailCache(groupId, updated);
          }
          self.setData({
            groupName: cacheData.groupName,
            myRole: myRole,
            isAdmin: isAdmin,
            members: normalizedMembers,
            loading: false
          });
          self._loadedOnce = true;
        } else {
          if (!self._loadedOnce) {
            self.setData({ loading: false });
          }
        }
      },
      fail: function() {
        if (!self._loadedOnce) {
          self.setData({ loading: false });
          wx.showToast({ title: '加载失败', icon: 'none' });
        }
      },
      complete: function() {
        self._loadingMembers = false;
        wx.stopPullDownRefresh();
        // 请求完成后检查是否有 pending refresh
        if (self._pendingMembersRefresh) {
          self._pendingMembersRefresh = false;
          self.loadMembers({ forceRefresh: true, preferCache: false, showLoading: false });
        }
      }
    });
  },

  _invalidateGroupCaches() {
    var groupId = this.data.groupId;
    groupCache.removeGroupMembersCache(groupId);
    groupCache.removeGroupDetailCache(groupId);
    groupCache.removeGroupListCache();
    groupCache.markGroupMembersDirty(groupId);
    groupCache.markGroupDetailDirty(groupId);
    groupCache.markGroupListDirty();
  },

  // ========== 邀请成员 ==========

  openMemberActionSheet() {
    var items = this.data.myRole === 'leader'
      ? ['邀请成员', '邀请副手', '通过标签添加']
      : ['邀请成员', '通过标签添加'];

    var self = this;
    wx.showActionSheet({
      itemList: items,
      success: function(res) {
        var text = items[res.tapIndex];
        if (text === '邀请成员') {
          self.setData({ inviteRole: 'member' });
          self.openInvitePanel();
        }
        if (text === '邀请副手') {
          self.setData({ inviteRole: 'deputy' });
          self.openInvitePanel();
        }
        if (text === '通过标签添加') self.openAddPanel();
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
    var self = this;
    var inviteRole = this.data.inviteRole;
    var groupId = this.data.groupId;
    this.setData({ inviteLoading: true });

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'createGroupInvite', groupId: groupId, role: inviteRole },
      success: function(res) {
        if (res.result && res.result.ok) {
          var path = res.result.path;
          var groupName = res.result.groupName;
          self.setData({ showInvitePanel: false });
          self._invitePath = path;
          self._inviteGroupName = groupName;
          wx.showModal({
            title: '邀请已生成',
            content: '点击确定后将通过小程序分享发送邀请。对方打开分享链接即可加入部落组。',
            confirmText: '分享',
            success: function(modalRes) {
              if (modalRes.confirm) {
                wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage'] });
              }
            }
          });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '生成邀请失败', icon: 'none' });
        }
      },
      fail: function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: function() {
        self.setData({ inviteLoading: false });
      }
    });
  },

  copyInviteLink() {
    if (!this._invitePath) return;
    wx.setClipboardData({
      data: this._invitePath,
      success: function() { wx.showToast({ title: '链接已复制', icon: 'success' }); }
    });
  },

  onShareAppMessage() {
    var path = this._invitePath || '/pages/group/join/join?groupId=' + this.data.groupId;
    var title = this._inviteGroupName
      ? '邀请你加入「' + this._inviteGroupName + '」'
      : '邀请你加入部落组';
    return { title: title, path: path };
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
    var self = this;
    var addPlayerTag = this.data.addPlayerTag;
    var addRole = this.data.addRole;
    var groupId = this.data.groupId;
    if (!addPlayerTag.trim()) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }

    this.setData({ adding: true });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'addGroupMember', groupId: groupId, playerTag: addPlayerTag.trim(), role: addRole },
      success: function(res) {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '添加成功', icon: 'success' });
          self.setData({ showAddPanel: false, addPlayerTag: '' });
          self._invalidateGroupCaches();
          self._loadedOnce = false;
          self.loadMembers({ forceRefresh: true, preferCache: false, showLoading: false });
        } else {
          var msg = (res.result && res.result.message) || '添加失败';
          wx.showModal({ title: '添加失败', content: msg, showCancel: false });
        }
      },
      fail: function() {
        wx.showModal({ title: '添加失败', content: '网络请求失败', showCancel: false });
      },
      complete: function() {
        self.setData({ adding: false });
      }
    });
  },

  // ========== 修改角色 / 转让 / 移除 ==========

  changeRole(e) {
    var self = this;
    var id = e.currentTarget.dataset.id;
    var role = e.currentTarget.dataset.role;
    var myRole = this.data.myRole;
    var groupId = this.data.groupId;
    var options = [];
    if (myRole === 'leader') {
      if (role !== 'deputy') options.push({ value: 'deputy', label: '设为副手' });
      if (role !== 'member') options.push({ value: 'member', label: '设为成员' });
    }
    if (options.length === 0) return;

    wx.showActionSheet({
      itemList: options.map(function(o) { return o.label; }),
      success: function(res) {
        var selected = options[res.tapIndex];
        wx.cloud.callFunction({
          name: 'groupService',
          data: { action: 'updateMemberRole', groupId: groupId, memberId: id, role: selected.value },
          success: function(r) {
            if (r.result && r.result.ok) {
              wx.showToast({ title: '已更新', icon: 'success' });
              self._invalidateGroupCaches();
              self._loadedOnce = false;
              self.loadMembers({ forceRefresh: true, preferCache: false, showLoading: false });
            } else {
              wx.showToast({ title: (r.result && r.result.message) || '操作失败', icon: 'none' });
            }
          }
        });
      }
    });
  },

  transferLeader(e) {
    var self = this;
    var memberId = e.currentTarget.dataset.id;
    var groupId = this.data.groupId;
    wx.showModal({
      title: '转让首领', content: '转让后你将变为副手，对方变为首领。确定转让？',
      confirmText: '转让', confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'transferLeader', groupId: groupId, targetMemberId: memberId },
            success: function(r) {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '转让成功', icon: 'success' });
                self._invalidateGroupCaches();
                self._loadedOnce = false;
                self.loadMembers({ forceRefresh: true, preferCache: false, showLoading: false });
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
    var self = this;
    var memberId = e.currentTarget.dataset.id;
    var groupId = this.data.groupId;
    wx.showModal({
      title: '移除成员', content: '确定移除该成员？',
      confirmText: '移除', confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'groupService',
            data: { action: 'removeGroupMember', groupId: groupId, memberId: memberId },
            success: function(r) {
              if (r.result && r.result.ok) {
                wx.showToast({ title: '已移除', icon: 'success' });
                self._invalidateGroupCaches();
                self._loadedOnce = false;
                self.loadMembers({ forceRefresh: true, preferCache: false, showLoading: false });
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
