// pages/binding/add/index.js
// 添加绑定页面 - 合并新增账号 & 新增部落（逻辑与原两个独立页保持一致）

Page({
  data: {
    targetType: 'player', // 'player' | 'clan'

    // ===== 账号部分 =====
    bindType: 'bind',    // 'bind' | 'follow'
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,
    loading: false,

    // ===== 部落部分 =====
    clanTag: '',
    clanInfo: null,
    clanBindType: 'follow', // 'manage' | 'follow'
    loadingFetch: false,
    loadingBind: false
  },

  onLoad(options) {
    // 支持从外部跳转时预设 tab
    if (options.type === 'clan') {
      this.setData({ targetType: 'clan' });
    }
  },

  // ===== 顶部 Tab 切换（账号 / 部落）=====
  switchTargetType(e) {
    const target = e.currentTarget.dataset.target;
    this.setData({ targetType: target });
  },

  // ===== 账号部分逻辑 =====

  switchBindType(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({ bindType: type, playerInfo: null, verified: null });
  },

  onPlayerTagInput(e) {
    this.setData({ playerTag: e.detail.value, playerInfo: null, verified: null });
  },

  onTokenInput(e) {
    this.setData({ apiToken: e.detail.value });
  },

  fetchPlayer() {
    let tag = (this.data.playerTag || '').trim();
    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    const { bindType } = this.data;
    const token = bindType === 'bind' ? (this.data.apiToken || '').trim() : '';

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

          if (bindType === 'bind') {
            wx.showToast({ title: '绑定并验证成功', icon: 'success' });
          } else {
            wx.showToast({ title: '关注成功', icon: 'success' });
          }

          // 保存到本地缓存，通知相关页面刷新
          wx.setStorageSync('defaultPlayer', player);
          const app = getApp();
          if (app && app.globalData) {
            app.globalData.needReloadVillage = true;
            app.globalData.needReloadWar = true;
          }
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

  // 完成，跳到首领页
  doBind() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  goFullProfile() {
    wx.switchTab({ url: '/pages/index/index' });
  },

  // ===== 部落部分逻辑 =====

  onClanTagInput(e) {
    this.setData({ clanTag: e.detail.value, clanInfo: null });
  },

  setClanBindType(e) {
    this.setData({ clanBindType: e.currentTarget.dataset.value });
  },

  fetchClan() {
    let tag = (this.data.clanTag || '').trim();
    if (!tag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingFetch: true, clanInfo: null });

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
        this.setData({ loadingFetch: false });
      }
    });
  },

  doBindClan() {
    const clan = this.data.clanInfo;
    if (!clan) return;

    const type = this.data.clanBindType;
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
            wx.setStorageSync('defaultClan', {
              clanTag: clanData.clanTag,
              clanName: clanData.clanName
            });
          }
          // 通知相关页面刷新
          const app = getApp();
          if (app && app.globalData) {
            app.globalData.needReloadClan = true;
            app.globalData.needReloadWar = true;
          }
          wx.showToast({ title: type === 'manage' ? '绑定成功' : '已关注', icon: 'success' });
          setTimeout(() => {
            wx.switchTab({ url: '/pages/index/index' });
          }, 1200);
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
