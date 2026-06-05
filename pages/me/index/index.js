// utils
const { maskOpenid } = require('../../../utils/cocFormat');
const { DEFAULT_PLAYER, DEFAULT_CLAN, USER_PROFILE } = require('../../../utils/storageKeys');
const cache = require('../../../utils/cache');
const iconService = require('../../../utils/cocIconService');

Page({
  data: {
    // 用户资料
    loading: true,
    loadedOnce: false,
    profile: null,
    openidMasked: '',
    avatarUrl: '',
    nickName: '',

    // 绑定统计
    playerCount: 0,
    clanCount: 0,

    // 默认账号
    defaultPlayer: null,

    // 缓存设置（已隐藏技术细节）
    // autoRefreshText: '30分钟自动刷新'
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 4 });
    }
    if (this.data.loadedOnce) return;
    this.loadProfile();
    this.loadStats();
    this.loadDefaultPlayer();
  },

  loadProfile() {
    this.setData({ loading: true });

    // 尝试从缓存读取 profile
    const profileCacheKey = cache.makeUserProfileKey();
    const cached = cache.getCache(profileCacheKey);
    if (cached.hit && !cached.expired) {
      const profile = cached.data;
      this.setData({
        profile,
        avatarUrl: profile.avatarUrl || '',
        nickName: profile.nickName || '',
        loading: false,
        loadedOnce: true
      });
      wx.setStorageSync(USER_PROFILE, profile);
    } else {
      wx.cloud.callFunction({
        name: 'userService',
        data: { action: 'getProfile' },
        success: (res) => {
          if (res.result && res.result.ok) {
            const profile = res.result.profile;
            cache.setCache(profileCacheKey, profile);
            this.setData({
              profile,
              avatarUrl: profile.avatarUrl || '',
              nickName: profile.nickName || '',
              loading: false
            });
            wx.setStorageSync(USER_PROFILE, profile);
          } else {
            this.setData({ loading: false, loadedOnce: true });
          }
        },
        fail: () => {
          this.setData({ loading: false, loadedOnce: true });
        }
      });
    }

    // 获取 openid 打码
    wx.cloud.callFunction({
      name: 'userService',
      data: { action: 'getLoginState' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ openidMasked: res.result.openidMasked || '' });
        }
      }
    });
  },

  loadStats() {
    // 玩家数
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ playerCount: (res.result.players || []).length });
        }
      }
    });
    // 部落数
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ clanCount: (res.result.clans || []).length });
        }
      }
    });
  },

  loadDefaultPlayer() {
    const player = wx.getStorageSync(DEFAULT_PLAYER);
    if (player) {
      if (!player.leagueIconUrl && player.rawPlayerSnapshot) {
        const snap = player.rawPlayerSnapshot;
        if (snap.leagueTier && snap.leagueTier.iconUrls) player.leagueIconUrl = snap.leagueTier.iconUrls.small || snap.leagueTier.iconUrls.large;
        else if (snap.league && snap.league.iconUrls) player.leagueIconUrl = snap.league.iconUrls.small || snap.league.iconUrls.tiny;
      }
      // Load builder hall icon
      if (player.builderHallLevel) {
        player.bhIcon = iconService.getIconByType('building', 'bh' + player.builderHallLevel);
      }
      this.setData({ defaultPlayer: player });
    }
  },

  // 选择头像
  onChooseAvatar(e) {
    const avatarUrl = e.detail.avatarUrl;
    if (avatarUrl) {
      this.setData({ avatarUrl });
    }
  },

  // 输入昵称
  onNickInput(e) {
    this.setData({ nickName: e.detail.value });
  },

  // 保存资料
  onSaveProfile() {
    const { nickName, avatarUrl } = this.data;
    wx.showLoading({ title: '保存中...' });
    wx.cloud.callFunction({
      name: 'userService',
      data: {
        action: 'updateProfile',
        nickName: nickName.trim(),
        avatarUrl: avatarUrl
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '保存成功', icon: 'success' });
          // 更新 profile 缓存
          const profileCacheKey = cache.makeUserProfileKey();
          const updatedProfile = { ...this.data.profile, nickName: nickName.trim(), avatarUrl };
          cache.setCache(profileCacheKey, updatedProfile);
          this.setData({ profile: updatedProfile });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '保存失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        wx.hideLoading();
      }
    });
  },

  // 清除缓存
  onClearCache() {
    wx.showModal({
      title: '清除本地数据',
      content: '将清除本地临时数据，不影响云端数据。下次进入页面将自动重新加载。',
      success: (res) => {
        if (res.confirm) {
          cache.clearCocCache();
          wx.showToast({ title: '已清除', icon: 'success' });
          this.setData({ defaultPlayer: null });
        }
      }
    });
  },

  // 重新同步
  onResync() {
    wx.showLoading({ title: '同步中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.players && res.result.players.length > 0) {
          const defaultTag = res.result.defaultPlayerTag;
          const player = res.result.players.find(p => p.playerTag === defaultTag) || res.result.players[0];
          if (!player.leagueIconUrl && player.rawPlayerSnapshot) {
            const snap = player.rawPlayerSnapshot;
            if (snap.leagueTier && snap.leagueTier.iconUrls) player.leagueIconUrl = snap.leagueTier.iconUrls.small || snap.leagueTier.iconUrls.large;
            else if (snap.league && snap.league.iconUrls) player.leagueIconUrl = snap.league.iconUrls.small || snap.league.iconUrls.tiny;
          }
          wx.setStorageSync(DEFAULT_PLAYER, player);
          this.setData({ defaultPlayer: player, playerCount: res.result.players.length });
          wx.showToast({ title: '同步完成', icon: 'success' });
        } else {
          wx.showToast({ title: '无绑定数据', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '同步失败', icon: 'none' });
      },
      complete: () => {
        wx.hideLoading();
      }
    });
  },

  // 跳转
  goBindPlayer() { wx.navigateTo({ url: '/pages/binding/add/index?type=player' }); },
  goBindClan() { wx.navigateTo({ url: '/pages/binding/add/index?type=clan' }); },
  goBuilderBase() {
    const tag = this.data.defaultPlayer && this.data.defaultPlayer.playerTag;
    if (tag) {
      wx.navigateTo({ url: '/pages/builder/index/index?playerTag=' + encodeURIComponent(tag) });
    } else {
      wx.navigateTo({ url: '/pages/builder/index/index' });
    }
  },
  goBindingManage(e) {
    const tab = e && e.currentTarget && e.currentTarget.dataset ? e.currentTarget.dataset.tab : '';
    const url = tab ? `/pages/binding/manage/manage?tab=${tab}` : '/pages/binding/manage/manage';
    wx.navigateTo({ url });
  },
  goAdmin() { wx.navigateTo({ url: '/pages/admin/admin' }); },
  goTheme() { wx.navigateTo({ url: '/pages/theme/index/index' }); },

  onShareAppMessage() {
    return { title: 'COC万能助手', path: '/pages/index/index' };
  }
});
