Page({
  data: {
    groupId: '',
    isEdit: false,
    name: '',
    description: '',
    mainClanTag: '',
    submitting: false
  },

  onLoad(options) {
    if (options.groupId) {
      this.setData({ groupId: options.groupId, isEdit: true });
      wx.setNavigationBarTitle({ title: '编辑部落组' });
      this.loadGroup();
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

  onNameInput(e) {
    this.setData({ name: e.detail.value });
  },

  onDescInput(e) {
    this.setData({ description: e.detail.value });
  },

  onMainClanTagInput(e) {
    this.setData({ mainClanTag: e.detail.value });
  },

  submit() {
    const { name, description, mainClanTag, isEdit, groupId } = this.data;
    if (!name.trim()) {
      wx.showToast({ title: '请输入部落组名称', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });

    if (isEdit) {
      // 编辑模式：目前只支持修改基本信息（通过 groupService 无 updateGroup action，先不实现编辑）
      wx.showToast({ title: '编辑功能开发中', icon: 'none' });
      this.setData({ submitting: false });
      return;
    }

    // 创建模式
    const data = {
      action: 'createGroup',
      name: name.trim(),
      description: description.trim()
    };
    if (mainClanTag.trim()) {
      data.mainClanTag = mainClanTag.trim();
    }

    wx.cloud.callFunction({
      name: 'groupService',
      data,
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '创建成功', icon: 'success' });
          setTimeout(() => {
            wx.navigateBack();
          }, 600);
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
