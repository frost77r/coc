Page({
  data: {
    groupId: '',
    isEdit: false,
    name: '',
    description: '',
    mainClanTag: '',
    submitting: false,
    // 我的部落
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
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'getGroupDetail', groupId: this.data.groupId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const { group } = res.result;
          this.setData({
            name: group.name || '',
            description: group.description || ''
          });
        }
      }
    });
  },

  loadMyClans() {
    this.setData({ loadingClans: true });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        const result = res.result || {};
        if (result.ok) {
          const clans = (result.clans || []).map(c => {
            const tag = c.clanTag || c.tag || '';
            return {
              ...c,
              clanTag: tag,
              clanName: c.clanName || c.name || '未命名部落',
              clanLevel: c.clanLevel || 0,
              badgeUrl: c.badgeUrl || (c.badgeUrls && (c.badgeUrls.small || c.badgeUrls.medium)) || '',
              warLeagueName: c.warLeague || c.warLeagueName || '',
              typeText: c.type === 'managed' ? '绑定部落' : (c.type === 'follow' ? '关注部落' : '部落')
            };
          });
          this.setData({ myClans: clans });
        }
      },
      fail: (err) => {
        console.error('读取我的部落失败:', err);
      },
      complete: () => {
        this.setData({ loadingClans: false });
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
    const tag = e.currentTarget.dataset.tag;
    if (!tag) return;
    this.setData({
      mainClanTag: tag,
      selectedMainClanTag: tag
    });
  },

  submit() {
    const { name, description, mainClanTag, isEdit, groupId } = this.data;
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

    const data = {
      action: 'createGroup',
      name: name.trim(),
      description: description.trim()
    };

    // 格式化总部标签
    let finalTag = mainClanTag.trim().toUpperCase();
    if (finalTag && !finalTag.startsWith('#')) finalTag = '#' + finalTag;
    if (finalTag) data.mainClanTag = finalTag;

    wx.cloud.callFunction({
      name: 'groupService',
      data,
      success: (res) => {
        if (res.result && res.result.ok) {
          const newGroupId = res.result.groupId || res.result.id;
          if (newGroupId) {
            wx.setStorageSync('currentGroupId', newGroupId);
          }
          wx.showToast({ title: '创建成功', icon: 'success' });
          if (newGroupId) {
            setTimeout(() => wx.redirectTo({ url: '/pages/group/detail/detail?groupId=' + newGroupId }), 600);
          } else {
            setTimeout(() => wx.navigateBack(), 600);
          }
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '创建失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ submitting: false });
      }
    });
  }
});
