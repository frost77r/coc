Page({
  data: {
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,
    loading: false,
    // 新增：绑定类型
    bindType: 'bind'  // bind: 绑定账号, follow: 关注账号
  },

  // 切换绑定类型
  switchBindType(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({
      bindType: type,
      playerInfo: null,
      verified: null
    });
  },

  onPlayerTagInput(e) {
    this.setData({ playerTag: e.detail.value, playerInfo: null, verified: null });
  },

  onTokenInput(e) {
    this.setData({ apiToken: e.detail.value });
  },

  fetchPlayer() {
    let tag = this.data.playerTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    const { bindType } = this.data;
    const token = bindType === 'bind' ? this.data.apiToken.trim() : '';

    // 绑定账号必须填写 Token
    if (bindType === 'bind' && !token) {
      wx.showToast({ title: '绑定账号需要填写 API Token', icon: 'none' });
      return;
    }

    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'accountService',
      data: {
        action: 'bindPlayer',
        playerTag: tag,
        token: token,
        bindType: bindType
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const player = res.result.player;
          this.setData({
            playerInfo: {
              name: player.playerName,
              townHallLevel: player.townHallLevel,
              trophies: player.trophies,
              clan: player.clanName ? { name: player.clanName, tag: player.clanTag } : null,
              heroTotalLevel: player.heroTotalLevel
            },
            verified: player.verified
          });

          // 根据绑定类型显示不同提示
          if (bindType === 'bind') {
            wx.showToast({ title: '绑定并验证成功', icon: 'success' });
          } else {
            wx.showToast({ title: '关注成功', icon: 'success' });
          }

          // 保存完整轻量 player 到本地缓存
          wx.setStorageSync('defaultPlayer', player);
          // 通知村庄页和对战页刷新
          const app = getApp();
          app.globalData.needReloadVillage = true;
          app.globalData.needReloadWar = true;
        } else {
          const msg = (res.result && res.result.message) || '操作失败';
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
    wx.switchTab({ url: '/pages/index/index' });
  },

  goFullProfile() {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
