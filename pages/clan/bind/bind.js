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
    const action = type === 'manage' ? 'bindClan' : 'followClan';

    this.setData({ loadingBind: true });

    wx.cloud.callFunction({
      name: 'clanService',
      data: {
        action: action,
        clanTag: clan.tag
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const clanData = res.result.clan;
          // 缓存到本地
          if (type === 'follow') {
            wx.setStorageSync('defaultClan', { clanTag: clanData.clanTag, clanName: clanData.clanName });
          }
          wx.showToast({ title: type === 'manage' ? '绑定成功' : '已关注', icon: 'success' });
          // 通知部落页和对战页刷新
          const app = getApp();
          app.globalData.needReloadClan = true;
          app.globalData.needReloadWar = true;
          setTimeout(() => { wx.switchTab({ url: '/pages/village/index/index' }); }, 1200);
        } else {
          const msg = (res.result && res.result.message) || '操作失败';
          wx.showModal({ title: '提示', content: msg, showCancel: false });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingBind: false });
      }
    });
  }
});
