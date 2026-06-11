var groupCache = require('../../../utils/groupCache');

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
    selectedMainClanTag: ''
  },

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId, isEdit: true });
      wx.setNavigationBarTitle({ title: '编辑部落组' });
      this.loadGroup();
    } else {
      this.loadMyClans();
    }
  },

  loadGroup() {
    var self = this;
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: function(res) {
        if (res.result && res.result.ok) {
          var group = res.result.group;
          self.setData({
            name: group.name || '',
            description: group.description || ''
          });
        }
      }
    });
  },

  loadMyClans() {
    this.setData({ loadingClans: true });
    var self = this;
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: function(res) {
        var result = res.result || {};
        if (result.ok) {
          var clans = (result.clans || []).map(function(c) {
            var tag = c.clanTag || c.tag || '';
            return Object.assign({}, c, {
              clanTag: tag,
              clanName: c.clanName || c.name || '未命名部落',
              clanLevel: c.clanLevel || 0,
              badgeUrl: c.badgeUrl || (c.badgeUrls && (c.badgeUrls.small || c.badgeUrls.medium)) || '',
              warLeagueName: c.warLeague || c.warLeagueName || '',
              typeText: c.type === 'managed' ? '绑定部落' : (c.type === 'follow' ? '关注部落' : '部落')
            });
          });
          self.setData({ myClans: clans });
        }
      },
      fail: function(err) {
        console.error('读取我的部落失败:', err);
      },
      complete: function() {
        self.setData({ loadingClans: false });
      }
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
      wx.showToast({ title: '编辑功能开发中', icon: 'none' });
      this.setData({ submitting: false });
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

    wx.cloud.callFunction({
      name: 'groupService',
      data: data,
      success: function(res) {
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
      },
      fail: function() {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: function() {
        self.setData({ submitting: false });
      }
    });
  }
});
