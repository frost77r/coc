const { callApi } = require('../../../utils/api');
// utils
const { maskOpenid } = require('../../../utils/cocFormat');
const { DEFAULT_PLAYER, DEFAULT_CLAN, USER_PROFILE } = require('../../../utils/storageKeys');
const cache = require('../../../utils/cache');
const bindingDomain = require('../../../utils/cache/domains/binding');
const iconService = require('../../../utils/cocIconService');
const upgradeAlertService = require('../../../utils/upgradeAlertService');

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

    // 游戏 3D 图标
    meIcons: {
      player: '',
      clan: '',
      clean: '',
      sync: '',
      alerts: '',
      feedback: ''
    },
    alertFinishedCount: 0
  },

  onLoad() {
    this._syncMeIcons();
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => this._syncMeIcons());
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
  },

  onUnload() {
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  _syncMeIcons() {
    this.setData({
      meIcons: {
        player: iconService.getHeroIcon('Barbarian King'),
        clan: iconService.getIconByType('village', 'Clan Castle'),
        clean: iconService.getSpellIcon('Recall Spell'),
        sync: iconService.getIconByType('village', 'Laboratory'),
        alerts: iconService.getIconByType('village', "Builder's Hut"),
        feedback: iconService.getEquipmentIcon('Healing Tome')
      }
    });
  },

  onShow() {
    // 设置 tabBar 选中状态（按路由计算索引，避免4/5Tab错位）
    if (typeof this.getTabBar === 'function' && this.getTabBar() && this.getTabBar().syncSelectedByRoute) {
      this.getTabBar().syncSelectedByRoute();
    }
    if (!this.data.loadedOnce) {
      this.loadProfile();
    }
    this.loadStats();
    this.loadDefaultPlayer();
    try {
      const s = upgradeAlertService.getHomeAlertSummary();
      const cnt = s ? Number(s.finishedCount || 0) : 0;
      if (cnt !== this.data.alertFinishedCount) this.setData({ alertFinishedCount: cnt });
    } catch (e) {}
  },

  goUpgradeAlerts() {
    wx.navigateTo({ url: '/pages/toolbox/upgrade-alerts/index' });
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
      callApi('userService', { action: 'getProfile' })
        .then((res) => {
          if (res.result && res.result.ok) {
            const profile = res.result.profile;
            cache.setCache(profileCacheKey, profile);
            this.setData({
              profile,
              avatarUrl: profile.avatarUrl || '',
              nickName: profile.nickName || '',
              loading: false,
              loadedOnce: true
            });
            wx.setStorageSync(USER_PROFILE, profile);
          } else {
            this.setData({ loading: false, loadedOnce: true });
          }
        }, () => {
          this.setData({ loading: false, loadedOnce: true });
        });
    }

    // 获取 openid 打码
    callApi('userService', { action: 'getLoginState' })
      .then((res) => {
        if (res.result && res.result.ok) {
          this.setData({ openidMasked: res.result.openidMasked || '' });
        }
      }, () => {});
  },

  loadStats() {
    const playersDirty = bindingDomain.peekPlayersDirty && bindingDomain.peekPlayersDirty();
    const clansDirty = bindingDomain.peekClansDirty && bindingDomain.peekClansDirty();

    Promise.all([
      bindingDomain.getPlayers({ preferCache: !playersDirty, forceRefresh: !!playersDirty }).catch(() => null),
      bindingDomain.getClans({ preferCache: !clansDirty, forceRefresh: !!clansDirty }).catch(() => null)
    ]).then(([playersRes, clansRes]) => {
      const patch = {};
      if (playersRes && Array.isArray(playersRes.data)) {
        const players = playersRes.data;
        if (players.length !== this.data.playerCount) {
          patch.playerCount = players.length;
        }
        const defaultPlayer = players.find(p => p.isDefault) || players[0] || null;
        if (defaultPlayer) {
          wx.setStorageSync(DEFAULT_PLAYER, defaultPlayer);
          const formatted = this._formatDefaultPlayer(defaultPlayer);
          patch.defaultPlayer = formatted;
        } else {
          wx.removeStorageSync(DEFAULT_PLAYER);
          if (this.data.defaultPlayer) patch.defaultPlayer = null;
        }
      }
      if (clansRes && Array.isArray(clansRes.data)) {
        if (clansRes.data.length !== this.data.clanCount) {
          patch.clanCount = clansRes.data.length;
        }
      }
      if (Object.keys(patch).length > 0) {
        this.setData(patch);
      }
    });
  },

  _formatDefaultPlayer(raw) {
    if (!raw) return null;
    const player = { ...raw };
    const isCn = !!(player.isCn || player.region === 'cn');
    player.isCn = isCn;
    player.region = isCn ? 'cn' : 'global';
    player.regionText = isCn ? '国服' : '国际服';
    player.leagueIconUrl = isCn
      ? (player.townHallLevel ? iconService.getTownHallIcon(player.townHallLevel) : '')
      : (iconService.getLeagueTierIcon(player.rawPlayerSnapshot || player) || player.leagueIconUrl || '');
    if (player.builderHallLevel) {
      player.bhIcon = iconService.getIconByType('building', 'bh' + player.builderHallLevel);
    }
    return player;
  },

  loadDefaultPlayer() {
    const player = wx.getStorageSync(DEFAULT_PLAYER);
    if (player) {
      this.setData({ defaultPlayer: this._formatDefaultPlayer(player) });
    } else if (this.data.defaultPlayer) {
      this.setData({ defaultPlayer: null });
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

  onPullDownRefresh() {
    bindingDomain.invalidateAll();
    this.setData({ loadedOnce: false });
    this.loadProfile();
    Promise.all([
      bindingDomain.getPlayers({ forceRefresh: true, preferCache: false }).catch(() => null),
      bindingDomain.getClans({ forceRefresh: true, preferCache: false }).catch(() => null)
    ]).then(() => {
      this.loadStats();
      this.loadDefaultPlayer();
    }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 保存资料
  onSaveProfile() {
    const trimmedNick = (this.data.nickName || '').trim();
    const avatarUrl = this.data.avatarUrl || '';
    if (trimmedNick.length > 20) {
      wx.showToast({ title: '昵称最多 20 个字', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中...' });
    callApi('userService', {
      action: 'updateProfile',
      nickName: trimmedNick,
      avatarUrl: avatarUrl
    })
      .then((res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: '保存成功', icon: 'success' });
          // 更新 profile 缓存
          const profileCacheKey = cache.makeUserProfileKey();
          const updatedProfile = { ...this.data.profile, nickName: trimmedNick, avatarUrl };
          cache.setCache(profileCacheKey, updatedProfile);
          this.setData({ profile: updatedProfile, nickName: trimmedNick });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '保存失败', icon: 'none' });
        }
      }, () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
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
          bindingDomain.invalidateAll();
          wx.showToast({ title: '已清除', icon: 'success' });
          this.setData({ loadedOnce: false });
          const app = getApp();
          if (app && app.globalData) {
            app.globalData.needReloadVillage = true;
            app.globalData.needReloadClan = true;
            app.globalData.needReloadWar = true;
          }
          this.loadStats();
        }
      }
    });
  },

  // 重新同步
  onResync() {
    wx.showLoading({ title: '同步中...' });
    bindingDomain.invalidateAll();
    Promise.all([
      bindingDomain.getPlayers({ forceRefresh: true, preferCache: false }),
      bindingDomain.getClans({ forceRefresh: true, preferCache: false }).catch(() => ({ data: [] }))
    ])
      .then(([playersRes, clansRes]) => {
        const players = (playersRes && playersRes.data) || [];
        const clans = (clansRes && clansRes.data) || [];
        const app = getApp();
        if (app && app.globalData) {
          app.globalData.needReloadVillage = true;
          app.globalData.needReloadClan = true;
          app.globalData.needReloadWar = true;
        }
        if (typeof this.getTabBar === 'function' && this.getTabBar() && this.getTabBar().checkBindingAndFilter) {
          this.getTabBar().checkBindingAndFilter();
        }
        if (players.length > 0) {
          const player = players.find(p => p.isDefault) || players[0];
          wx.setStorageSync(DEFAULT_PLAYER, player);
          this.setData({
            defaultPlayer: this._formatDefaultPlayer(player),
            playerCount: players.length,
            clanCount: clans.length
          });
          wx.showToast({ title: '同步完成', icon: 'success' });
        } else {
          wx.removeStorageSync(DEFAULT_PLAYER);
          this.setData({ defaultPlayer: null, playerCount: 0, clanCount: clans.length });
          wx.showToast({ title: '无绑定数据', icon: 'none' });
        }
      }, () => {
        wx.showToast({ title: '同步失败', icon: 'none' });
      })
      .finally(() => {
        wx.hideLoading();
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
  goTheme() { wx.navigateTo({ url: '/pages/theme/index/index' }); },

  onShareAppMessage() {
    return { title: 'COC万能助手', path: '/pages/index/index' };
  }
});
