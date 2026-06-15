var groupCache = require('../../../utils/groupCache');

var ROLE_TEXT_MAP = { leader: '首领', deputy: '副手', member: '成员' };
var TYPE_TEXT_MAP = { main: '总部', branch: '分部' };
var MANAGER_ROLES = ['leader', 'deputy', 'coLeader', 'admin'];
var DEFAULT_AVATAR = '';
var MEMBERS_PREVIEW_LIMIT = 5;
var CLANS_PREVIEW_LIMIT = 5;

function canManageGroupRole(role) {
  return MANAGER_ROLES.indexOf(role) !== -1;
}

Page({
  data: {
    groupId: '',
    loading: true,
    group: null,
    myRole: '',
    members: [],
    membersPreview: [],
    clans: [],
    clansPreview: [],
    isAdmin: false,
    canEditGroup: false,
    canManageGroup: false,
    pendingRequestCount: 0,
    leavingGroup: false,
    membersCollapsed: false,
    clansCollapsed: false
  },

  _loadingDetail: false,
  _pendingDetailRefresh: false,
  _loadedOnce: false,

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
      wx.setStorageSync('currentGroupId', options.groupId);
      this._showCachedDetail(options.groupId);
    }
  },

  onShow() {
    if (!this.data.groupId) return;

    // peek 而非 consume
    var dirty = groupCache.peekGroupDetailDirty(this.data.groupId);
    this.loadDetail({
      preferCache: true,
      forceRefresh: dirty,
      backgroundRefresh: true,
      showLoading: !this.data.group
    });
  },

  onPullDownRefresh() {
    this.loadDetail({ forceRefresh: true, preferCache: false, showLoading: false, source: 'pull' });
  },

  normalizeDetailResult(result) {
    var group = result.group;
    var myRole = result.myRole;
    var members = result.members || [];
    var clans = result.clans || [];
    var isAdmin = myRole === 'leader' || myRole === 'deputy';
    var canEdit = canManageGroupRole(myRole);

    var normalizedMembers = members.map(function(m) {
      var displayName = m.displayName || m.nickName || m.wxNickName || m.playerName || m.playerTag || '成员';
      var avatarUrl = m.avatarUrl || m.wxAvatarUrl || DEFAULT_AVATAR;
      return Object.assign({}, m, {
        roleText: ROLE_TEXT_MAP[m.role] || m.role,
        displayName: displayName,
        avatarUrl: avatarUrl
      });
    });

    var normalizedClans = clans.map(function(c) {
      return Object.assign({}, c, { typeText: TYPE_TEXT_MAP[c.type] || c.type });
    });

    return {
      group: group,
      myRole: myRole,
      members: normalizedMembers,
      membersPreview: normalizedMembers.slice(0, MEMBERS_PREVIEW_LIMIT),
      clans: normalizedClans,
      clansPreview: normalizedClans.slice(0, CLANS_PREVIEW_LIMIT),
      isAdmin: isAdmin,
      canEditGroup: canEdit,
      canManageGroup: canEdit,
      pendingRequestCount: result.pendingRequestCount || 0
    };
  },

  _buildSetDataFromNormalized(normalized) {
    return {
      group: normalized.group,
      myRole: normalized.myRole,
      members: normalized.members,
      membersPreview: normalized.membersPreview,
      clans: normalized.clans,
      clansPreview: normalized.clansPreview,
      isAdmin: normalized.isAdmin,
      canEditGroup: normalized.canEditGroup,
      canManageGroup: normalized.canManageGroup,
      pendingRequestCount: normalized.pendingRequestCount,
      loading: false
    };
  },

  _showCachedDetail(groupId) {
    var cacheResult = groupCache.getGroupDetailCache(groupId);
    if (cacheResult.hit && cacheResult.data) {
      this.setData(this._buildSetDataFromNormalized(cacheResult.data));
      return true;
    }
    return false;
  },

  loadDetail(options) {
    if (this._loadingDetail) {
      if (options && options.forceRefresh) this._pendingDetailRefresh = true;
      return;
    }
    this._loadingDetail = true;

    var opts = options || {};
    var forceRefresh = !!opts.forceRefresh;
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;
    var groupId = this.data.groupId;

    // 1. 缓存优先
    if (preferCache) {
      var cacheResult = groupCache.getGroupDetailCache(groupId);
      if (cacheResult.hit && cacheResult.data) {
        if (!this._loadedOnce) {
          this.setData(this._buildSetDataFromNormalized(cacheResult.data));
          this._loadedOnce = true;
        }
        if (!cacheResult.expired && !forceRefresh) {
          this._loadingDetail = false;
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
    if (forceRefresh) groupCache.consumeGroupDetailDirty(groupId);

    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: groupId },
      success: function(res) {
        if (res.result && res.result.ok) {
          var normalized = self.normalizeDetailResult(res.result);
          groupCache.setGroupDetailCache(groupId, normalized);
          // 同步写入 members 和 clans 缓存，供子页面秒开
          groupCache.setGroupMembersCache(groupId, {
            groupName: normalized.group ? normalized.group.name : '',
            myRole: normalized.myRole,
            isAdmin: normalized.isAdmin,
            members: normalized.members
          });
          groupCache.setGroupClansCache(groupId, {
            myRole: normalized.myRole,
            isAdmin: normalized.isAdmin,
            clans: normalized.clans
          });
          self.setData(self._buildSetDataFromNormalized(normalized));
          self._loadedOnce = true;
        } else {
          if (!self._loadedOnce) {
            self.setData({ loading: false });
            wx.showToast({ title: (res.result && res.result.message) || '加载失败', icon: 'none' });
          }
        }
      },
      fail: function() {
        if (!self._loadedOnce) {
          self.setData({ loading: false });
          wx.showToast({ title: '网络请求失败', icon: 'none' });
        }
      },
      complete: function() {
        self._loadingDetail = false;
        wx.stopPullDownRefresh();
        // 请求完成后检查是否有 pending refresh
        if (self._pendingDetailRefresh) {
          self._pendingDetailRefresh = false;
          self.loadDetail({ forceRefresh: true, preferCache: false, showLoading: false });
        }
      }
    });
  },

  // ========== 导航 ==========

  goToMembers() {
    wx.navigateTo({ url: '/pages/group/members/members?groupId=' + this.data.groupId });
  },

  goToClans() {
    wx.navigateTo({ url: '/pages/group/clans/clans?groupId=' + this.data.groupId });
  },

  goEditGroup() {
    var groupId = this.data.groupId || (this.data.group && this.data.group._id);
    if (!groupId) {
      wx.showToast({ title: '缺少部落组 ID', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/group/edit/edit?groupId=' + encodeURIComponent(groupId)
    });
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

  // ========== 展开/收起 ==========

  toggleMembersCollapsed() {
    this.setData({ membersCollapsed: !this.data.membersCollapsed });
  },

  toggleClansCollapsed() {
    this.setData({ clansCollapsed: !this.data.clansCollapsed });
  },

  // ========== 设置 ==========

  onJoinApprovalChange(e) {
    var self = this;
    var required = e.detail.value;
    wx.cloud.callFunction({
      name: 'groupService',
      data: {
        action: 'updateGroupJoinSettings',
        groupId: this.data.groupId,
        joinApprovalRequired: required
      },
      success: function(res) {
        if (res.result && res.result.ok) {
          self.setData({ 'group.joinApprovalRequired': required });
          groupCache.removeGroupDetailCache(self.data.groupId);
          groupCache.removeGroupListCache();
          groupCache.markGroupDetailDirty(self.data.groupId);
          groupCache.markGroupListDirty();
          wx.showToast({ title: required ? '已开启审核' : '已关闭审核', icon: 'success' });
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
          self.setData({ 'group.joinApprovalRequired': !required });
        }
      },
      fail: function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
        self.setData({ 'group.joinApprovalRequired': !required });
      }
    });
  },

  // ========== 退出 ==========

  onLeaveGroup() {
    var isLeader = this.data.myRole === 'leader';
    var memberCount = (this.data.members || []).length;

    if (isLeader && memberCount > 1) {
      wx.showModal({
        title: '无法退出',
        content: '你是首领，当前部落组还有其他成员。请先转让首领或移除其他成员后再退出。',
        showCancel: false
      });
      return;
    }

    var content = '退出后将无法查看该部落组数据和报名入口，确定退出吗？';
    if (isLeader && memberCount <= 1) {
      content = '你是该部落组唯一成员，退出后该部落组将被停用，确定退出吗？';
    }

    var self = this;
    wx.showModal({
      title: '确认退出部落组',
      content: content,
      confirmText: '退出',
      confirmColor: '#EF4444',
      success: function(res) {
        if (res.confirm) self.doLeaveGroup();
      }
    });
  },

  doLeaveGroup() {
    if (this.data.leavingGroup) return;
    this.setData({ leavingGroup: true });

    var self = this;
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'leaveGroup', groupId: this.data.groupId },
      success: function(res) {
        var result = res.result || {};
        if (!result.ok) {
          wx.showModal({ title: '退出失败', content: result.message || '请稍后重试', showCancel: false });
          return;
        }
        wx.showToast({ title: result.groupDisabled ? '已退出并停用' : '已退出', icon: 'success' });
        // 清除所有相关缓存
        groupCache.removeGroupAllCache(self.data.groupId);
        groupCache.removeGroupListCache();
        groupCache.markGroupListDirty();
        var cachedGroupId = wx.getStorageSync('currentGroupId');
        if (cachedGroupId === self.data.groupId) {
          wx.removeStorageSync('currentGroupId');
        }
        setTimeout(function() {
          wx.switchTab({ url: '/pages/group/index/index' });
        }, 500);
      },
      fail: function() {
        wx.showModal({ title: '退出失败', content: '网络异常，请稍后重试', showCancel: false });
      },
      complete: function() {
        self.setData({ leavingGroup: false });
      }
    });
  }
});
