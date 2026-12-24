const { callApi } = require('../../../utils/api');
var groupCache = require('../../../utils/groupCache');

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

  _loadingProfile: false,
  _loadedOnce: false,

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId });
      this.loadMyProfile({ preferCache: true, showLoading: true });
    }
  },

  onShow() {
    if (this.data.groupId && !this._loadedOnce) {
      this.loadMyProfile({ preferCache: true, showLoading: true });
    }
  },

  loadMyProfile(options) {
    if (this._loadingProfile) return;
    this._loadingProfile = true;

    var opts = options || {};
    var preferCache = opts.preferCache !== false;
    var showLoading = !!opts.showLoading;

    var self = this;
    var groupId = this.data.groupId;

    // 尝试从 members cache 中读取当前用户的 profile
    if (preferCache) {
      var membersCache = groupCache.getGroupMembersCache(groupId);
      if (membersCache.hit && membersCache.data) {
        self._applyProfileFromCache(membersCache.data);
        self._loadingProfile = false;
        return;
      }
      // 也尝试从 detail cache 中读取
      var detailCache = groupCache.getGroupDetailCache(groupId);
      if (detailCache.hit && detailCache.data) {
        self._applyProfileFromCache(detailCache.data);
        self._loadingProfile = false;
        return;
      }
    }

    if (showLoading) {
      this.setData({ loading: true });
    }

    callApi('groupService', { action: 'getGroupDetail', groupId: groupId })
      .then(function(res) {
        if (res.result && res.result.ok) {
          self._applyProfileFromCache(res.result);
        } else {
          self.setData({ loading: false });
          wx.showToast({ title: (res.result && res.result.message) || '加载失败', icon: 'none' });
        }
      }, function() {
        self.setData({ loading: false });
        wx.showToast({ title: '加载失败', icon: 'none' });
      })
      .finally(function() {
        self._loadingProfile = false;
      });
  },

  _applyProfileFromCache(cacheData) {
    var members = (cacheData && cacheData.members) || [];
    var myOpenid = wx.getStorageSync('openid') || '';
    var me = null;
    if (myOpenid) {
      me = members.find(function(m) { return m._openid === myOpenid || m.openid === myOpenid; }) || null;
    }
    if (!me) {
      me = members.find(function(m) { return m.isSelf; }) || null;
    }
    var patch = { loading: false };
    if (me) {
      patch.displayName = me.displayName || me.nickName || '';
      patch.avatarUrl = me.avatarUrl || '';
      patch.playerTag = me.playerTag || '';
      patch.playerName = me.playerName || '';
    }
    this.setData(patch);
    this._loadedOnce = true;
  },

  onDisplayNameInput(e) { this.setData({ displayName: e.detail.value }); },
  onPlayerTagInput(e) { this.setData({ playerTag: e.detail.value }); },

  save() {
    if (this.data.saving) return;
    var self = this;
    var groupId = this.data.groupId;
    var displayName = (this.data.displayName || '').trim();
    var avatarUrl = this.data.avatarUrl || '';
    var playerTag = (this.data.playerTag || '').trim().toUpperCase();
    if (!displayName) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }
    if (displayName.length > 20) {
      wx.showToast({ title: '昵称最多 20 个字', icon: 'none' });
      return;
    }
    if (playerTag && !playerTag.startsWith('#')) {
      playerTag = '#' + playerTag;
    }
    this.setData({ saving: true, displayName: displayName, playerTag: playerTag });

    callApi('groupService', {
      action: 'updateMyGroupProfile',
      groupId: groupId,
      displayName: displayName,
      avatarUrl: avatarUrl,
      playerTag: playerTag
    })
      .then(function(res) {
        if (res.result && res.result.ok) {
          // 保存成功：完整失效相关缓存
          groupCache.removeGroupMembersCache(groupId);
          groupCache.removeGroupDetailCache(groupId);
          groupCache.removeGroupListCache();
          groupCache.markGroupMembersDirty(groupId);
          groupCache.markGroupDetailDirty(groupId);
          groupCache.markGroupListDirty();
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(function() { wx.navigateBack(); }, 600);
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '保存失败', icon: 'none' });
        }
      }, function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(function() {
        self.setData({ saving: false });
      });
  }
});
