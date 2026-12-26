const { callApi } = require('../../../utils/api');
const bindingDomain = require('../../../utils/cache/domains/binding');
const cnStore = require('../../../utils/cnAccountStore');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const upgradeAlertService = require('../../../utils/upgradeAlertService');
const haptics = require('../../../utils/haptics');
// pages/binding/add/index.js
// 添加绑定页面 - 支持国际服（API 绑定/关注）、国服（JSON 导入）与部落绑定

Page({
  data: {
    targetType: 'player', // 'player' | 'clan'
    serverRegion: 'global', // 'global' | 'cn'

    // ===== 国际服账号部分 =====
    bindType: 'bind',    // 'bind' | 'follow'
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,
    loading: false,

    // ===== 国服 JSON 导入部分 =====
    cnRawJson: '',
    cnNickname: '',
    cnPreview: null,
    cnError: '',
    cnExistingUpdate: false,
    showManualJson: false,

    // ===== 部落部分 =====
    clanTag: '',
    clanInfo: null,
    clanBindType: 'follow', // 'manage' | 'follow'
    loadingFetch: false,
    loadingBind: false
  },

  onLoad(options) {
    const patch = {};
    if (options && options.type === 'clan') {
      patch.targetType = 'clan';
    }
    if (options && options.server === 'cn') {
      patch.targetType = 'player';
      patch.serverRegion = 'cn';
    }
    if (Object.keys(patch).length > 0) {
      this.setData(patch);
    }
  },

  // ===== 顶部 Tab 切换（账号 / 部落）=====
  switchTargetType(e) {
    const target = e.currentTarget.dataset.target;
    if (!target || target === this.data.targetType) return;
    haptics.tap();
    this.setData({ targetType: target });
  },

  // ===== 服区切换（国际服 / 国服）=====
  switchServerRegion(e) {
    const region = e.currentTarget.dataset.region;
    if (!region || region === this.data.serverRegion) return;
    haptics.tap();
    this.setData({ serverRegion: region });
  },

  // ===== 国服 JSON 导入逻辑 =====

  onToggleManualJson() {
    this.setData({ showManualJson: !this.data.showManualJson });
  },

  onCnJsonInput(e) {
    this.setData({ cnRawJson: e.detail.value, cnError: '' });
  },

  onCnNicknameInput(e) {
    this.setData({ cnNickname: e.detail.value });
  },

  onPasteCnJson() {
    haptics.tap();
    wx.getClipboardData({
      success: (res) => {
        const text = (res && res.data) || '';
        if (!text.trim()) {
          wx.showToast({ title: '剪贴板为空，请先在游戏内复制导出数据', icon: 'none' });
          return;
        }
        this._parseCnJsonText(text);
      },
      fail: () => {
        this.setData({ showManualJson: true });
        wx.showToast({ title: '读取剪贴板失败，请手动粘贴到下方输入框', icon: 'none' });
      }
    });
  },

  onParseManualCnJson() {
    haptics.tap();
    this._parseCnJsonText(this.data.cnRawJson);
  },

  _parseCnJsonText(rawText) {
    try {
      const rawObj = villageJsonAdapter.parseRawVillageJson(rawText);
      const previewPlayer = villageJsonAdapter.adaptVillageJsonToPlayer(rawObj, {
        customName: this.data.cnNickname
      });
      cnStore.assertNotGlobalTag(previewPlayer.tag);
      const existing = cnStore.getAccountMeta(previewPlayer.tag);
      const nextNick = this.data.cnNickname || (existing ? existing.playerName : '');
      const cnMeta = previewPlayer.cnMeta || {};
      this.setData({
        cnRawJson: typeof rawText === 'string' ? rawText : JSON.stringify(rawObj),
        cnNickname: nextNick,
        cnExistingUpdate: !!existing,
        cnError: '',
        cnPreview: {
          tag: previewPlayer.tag,
          townHallLevel: previewPlayer.townHallLevel || 1,
          builderHallLevel: previewPlayer.builderHallLevel || 0,
          heroTotalLevel: cnMeta.heroTotalLevel || 0,
          equipmentOwned: cnMeta.equipmentOwned || 0,
          activeUpgradeCount: cnMeta.activeUpgradeCount || 0,
          overallPct: cnMeta.overallPct || 0
        }
      });
      haptics.success();
      wx.showToast({ title: existing ? '已识别已有国服账号，可覆盖更新' : '解析成功', icon: 'success' });
    } catch (err) {
      this.setData({
        cnPreview: null,
        cnError: (err && err.message) || '解析失败，请确认复制了游戏内导出的完整 JSON'
      });
    }
  },

  onSaveCnAccount() {
    if (!this.data.cnRawJson) {
      wx.showToast({ title: '请先粘贴并解析国服 JSON', icon: 'none' });
      return;
    }
    try {
      const res = cnStore.upsertFromJson(this.data.cnRawJson, {
        customName: (this.data.cnNickname || '').trim(),
        setAsDefault: true
      });
      upgradeAlertService.clearHandledForTag(res.account.playerTag);
      const freshRaw = cnStore.getRawJson(res.account.playerTag);
      if (freshRaw) {
        upgradeAlertService.syncAccountUpgradesToCloud(res.account.playerTag, res.account.playerName, 'cn', freshRaw);
      }
      bindingDomain.invalidatePlayers();
      wx.setStorageSync('defaultPlayer', res.account);
      const app = getApp();
      if (app && app.globalData) {
        app.globalData.needReloadVillage = true;
        app.globalData.needReloadWar = true;
      }
      haptics.success();
      wx.showToast({
        title: res.isUpdate ? '已更新国服账号' : '国服账号添加成功',
        icon: 'success'
      });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/index/index' });
      }, 450);
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    }
  },

  // ===== 国际服账号部分逻辑 =====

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

    callApi('accountService', {
      action: 'bindPlayer',
      playerTag: tag,
      token: token,
      bindType: bindType
    })
      .then((res) => {
        if (res.result && res.result.ok) {
          const player = Object.assign({}, res.result.player, {
            region: 'global',
            regionText: '国际服',
            isCn: false,
            isDefault: true
          });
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

          wx.showToast({ title: bindType === 'bind' ? '绑定并验证成功' : '关注成功', icon: 'success' });

          cnStore.setActiveDefaultMeta(player.playerTag, 'global');
          bindingDomain.invalidatePlayers();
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
      }, () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(() => {
        this.setData({ loading: false });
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

    callApi('cocApiService', { action: 'getClan', tag: tag })
      .then((res) => {
        if (res.result && res.result.ok) {
          this.setData({ clanInfo: res.result.data });
          wx.showToast({ title: '读取成功', icon: 'success' });
        } else {
          const msg = (res.result && res.result.message) || '读取失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      }, () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(() => {
        this.setData({ loadingFetch: false });
      });
  },

  doBindClan() {
    const { clanInfo, clanBindType } = this.data;
    if (!clanInfo) return;

    this.setData({ loadingBind: true });

    callApi('clanService', {
      action: 'bindClan',
      clanTag: clanInfo.tag,
      type: clanBindType
    })
      .then((res) => {
        if (res.result && res.result.ok) {
          wx.showToast({ title: clanBindType === 'manage' ? '管理绑定成功' : '关注成功', icon: 'success' });
          bindingDomain.invalidateClans();
          const app = getApp();
          if (app && app.globalData) {
            app.globalData.needReloadClan = true;
            app.globalData.needReloadWar = true;
          }
          setTimeout(() => {
            wx.navigateBack({ fail: () => wx.switchTab({ url: '/pages/index/index' }) });
          }, 500);
        } else {
          const msg = (res.result && res.result.message) || '操作失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      }, () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      })
      .finally(() => {
        this.setData({ loadingBind: false });
      });
  }
});
