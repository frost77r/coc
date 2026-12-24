const { callApi } = require('../../../utils/api');
var groupCache = require('../../../utils/groupCache');
var bindingDomain = require('../../../utils/cache/domains/binding');

var MANAGER_ROLES = ['leader', 'deputy', 'coLeader', 'admin'];

function canManageGroupRole(role) {
  return MANAGER_ROLES.indexOf(role) !== -1;
}

Page({
  data: {
    groupId: '',
    isEdit: false,
    name: '',
    description: '',
    mainClanTag: '',
    submitting: false,
    myClans: [],
    loadingClans: false,
    selectedMainClanTag: '',
    authChecked: false,
    authPassed: false
  },

  _loadingGroup: false,

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId, isEdit: true });
      wx.setNavigationBarTitle({ title: '编辑部落组' });
      this.loadGroup({ preferCache: true });
    } else {
      this.loadMyClans();
      this.setData({ authChecked: true, authPassed: true });
    }
  },

  loadGroup(options) {
    if (this._loadingGroup) return;
    this._loadingGroup = true;

    var opts = options || {};
    var preferCache = opts.preferCache !== false;

    var self = this;
    var groupId = this.data.groupId;

    // 优先从 detail cache 读取 name/description/myRole
    if (preferCache) {
      var cacheResult = groupCache.getGroupDetailCache(groupId);
      if (cacheResult.hit && cacheResult.data) {
        var group = cacheResult.data.group;
        var myRole = cacheResult.data.myRole || '';
        if (group) {
          self._loadingGroup = false;
          if (!canManageGroupRole(myRole)) {
            self.setData({ authChecked: true, authPassed: false });
            wx.showToast({ title: '仅首领或副手可以编辑', icon: 'none' });
            setTimeout(function() { wx.navigateBack(); }, 800);
            return;
          }
          self.setData({
            name: group.name || '',
            description: group.description || '',
            authChecked: true,
            authPassed: true
          });
          return;
        }
      }
    }

    // 缓存未命中，从后端加载
    callApi('groupService', { action: 'getGroupDetail', groupId: groupId })
      .then(function(res) {
        if (res.result && res.result.ok) {
          var group = res.result.group;
          var myRole = res.result.myRole || '';
          if (!canManageGroupRole(myRole)) {
            self.setData({ authChecked: true, authPassed: false });
            wx.showToast({ title: '仅首领或副手可以编辑', icon: 'none' });
            setTimeout(function() { wx.navigateBack(); }, 800);
            return;
          }
          self.setData({
            name: group.name || '',
            description: group.description || '',
            authChecked: true,
            authPassed: true
          });
        } else {
          wx.showToast({ title: '加载失败', icon: 'none' });
          setTimeout(function() { wx.navigateBack(); }, 800);
        }
      }, function() {
        wx.showToast({ title: '加载失败', icon: 'none' });
        setTimeout(function() { wx.navigateBack(); }, 800);
      })
      .finally(function() {
        self._loadingGroup = false;
      });
  },

  loadMyClans() {
    this.setData({ loadingClans: true });
    var self = this;
    bindingDomain.getClans({ preferCache: true })
      .then(function(res) {
        var clans = (res.data || []).map(function(c) {
          var tag = c.clanTag || c.tag || '';
          return Object.assign({}, c, {
            clanTag: tag,
            clanName: c.clanName || c.name || '未命名部落',
            clanLevel: c.clanLevel || 0,
            badgeUrl: c.badgeUrl || (c.badgeUrls && (c.badgeUrls.small || c.badgeUrls.medium)) || '',
            warLeagueName: c.warLeague || c.warLeagueName || '',
            typeText: (c.type === 'manage' || c.type === 'managed') ? '管理部落' : (c.type === 'follow' ? '关注部落' : '部落')
          });
        });
        self.setData({ myClans: clans });
      }, function(err) {
        console.error('读取我的部落失败:', err);
      })
      .finally(function() {
        self.setData({ loadingClans: false });
      });
  },

  onNameInput(e) {
    this.setData({ name: e.detail.value });
  },

  onDescInput(e) {
    this.setData({ description: e.detail.value });
  },

  onMainClanTagInput(e) {
    this.setData({
      mainClanTag: e.detail.value,
      selectedMainClanTag: ''
    });
  },

  selectMainClan(e) {
    var tag = e.currentTarget.dataset.tag;
    if (!tag) return;
    this.setData({
      mainClanTag: tag,
      selectedMainClanTag: tag
    });
  },

  submit() {
    if (this.data.submitting) return;
    var self = this;
    var name = this.data.name;
    var description = this.data.description;
    var mainClanTag = this.data.mainClanTag;
    var isEdit = this.data.isEdit;
    var groupId = this.data.groupId;
    if (!name.trim()) {
      wx.showToast({ title: '请输入部落组名称', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });

    if (isEdit) {
      // 编辑模式：调用 updateGroup 接口
      callApi('groupService', {
        action: 'updateGroup',
        groupId: groupId,
        name: name.trim(),
        description: description.trim()
      })
        .then(function(res) {
          if (res.result && res.result.ok) {
            // 更新成功：失效所有相关缓存
            groupCache.removeGroupDetailCache(groupId);
            groupCache.removeGroupMembersCache(groupId);
            groupCache.removeGroupClansCache(groupId);
            groupCache.removeGroupListCache();
            groupCache.markGroupDetailDirty(groupId);
            groupCache.markGroupListDirty();
            wx.showToast({ title: '保存成功', icon: 'success' });
            setTimeout(function() { wx.navigateBack(); }, 600);
          } else {
            var msg = (res.result && res.result.message) || '保存失败';
            wx.showToast({ title: msg, icon: 'none' });
            // 权限不足时返回
            if (msg.indexOf('首领') !== -1 || msg.indexOf('副手') !== -1) {
              setTimeout(function() { wx.navigateBack(); }, 800);
            }
          }
        }, function() {
          wx.showToast({ title: '网络请求失败', icon: 'none' });
        })
        .finally(function() {
          self.setData({ submitting: false });
        });
      return;
    }

    var data = {
      action: 'createGroup',
      name: name.trim(),
      description: description.trim()
    };

    var finalTag = mainClanTag.trim().toUpperCase();
    if (finalTag && !finalTag.startsWith('#')) finalTag = '#' + finalTag;
    if (finalTag) data.mainClanTag = finalTag;

    callApi('groupService', data)
      .then(function(res) {
        if (res.result && res.result.ok) {
          var newGroupId = res.result.groupId || res.result.id;
          if (newGroupId) {
            wx.setStorageSync('currentGroupId', newGroupId);
          }
          // 创建成功：失效 group list 缓存
          groupCache.removeGroupListCache();
          groupCache.markGroupListDirty();
          wx.showToast({ title: '创建成功', icon: 'success' });
          if (newGroupId) {
            setTimeout(function() { wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + newGroupId }); }, 600);
          } else {
            setTimeout(function() { wx.navigateBack(); }, 600);
          }
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '创建失败', icon: 'none' });
        }
      }, function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(function() {
        self.setData({ submitting: false });
      });
  }
});
