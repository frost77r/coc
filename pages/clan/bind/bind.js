Page({
  data: {
    clanTag: '',
    clanInfo: null,
    bindType: 'follow',
    loading: false,
    loadingBind: false
  },

  onClanTagInput(e) {
    this.setData({ clanTag: e.detail.value, clanInfo: null });
  },

  setBindType(e) {
    this.setData({ bindType: e.currentTarget.dataset.value });
  },

  fetchClan() {
    let tag = this.data.clanTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ clanInfo: res.result.data });
          wx.showToast({ title: '读取成功', icon: 'success' });
        } else {
          const msg = (res.result && res.result.message) || '读取失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  doBind() {
    const clan = this.data.clanInfo;
    if (!clan) return;

    const type = this.data.bindType;
    const entry = {
      clanTag: clan.tag,
      clanName: clan.name,
      type: type,
      clanLevel: clan.clanLevel,
      members: clan.members
    };

    // 读取现有绑定
    const clans = wx.getStorageSync('boundClans') || [];
    const exists = clans.findIndex(c => c.clanTag === clan.tag);
    if (exists >= 0) {
      clans[exists] = entry;
    } else {
      clans.push(entry);
    }
    wx.setStorageSync('boundClans', clans);

    // 如果是关注部落，也存为默认部落
    if (type === 'follow') {
      wx.setStorageSync('defaultClan', { clanTag: clan.tag, clanName: clan.name });
    }

    wx.showToast({ title: type === 'manage' ? '绑定成功' : '已关注', icon: 'success' });
    setTimeout(() => {
      wx.navigateBack();
    }, 1200);
  }
});
