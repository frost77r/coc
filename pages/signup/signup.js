Page({
  data: {
    clanTag: '',
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,
    status: '报名',
    mode: '都可以',
    availableTime: '',
    heroUpgrading: '否',
    note: '',
    loadingPlayer: false,
    loadingVerify: false,
    loadingSubmit: false
  },

  onLoad() {
    const cached = wx.getStorageSync('clanTag');
    if (cached) {
      this.setData({ clanTag: cached });
    }
  },

  onClanTagInput(e) { this.setData({ clanTag: e.detail.value }); },
  onPlayerTagInput(e) { this.setData({ playerTag: e.detail.value, playerInfo: null, verified: null }); },
  onTokenInput(e) { this.setData({ apiToken: e.detail.value }); },
  onAvailableTimeInput(e) { this.setData({ availableTime: e.detail.value }); },
  onNoteInput(e) { this.setData({ note: e.detail.value }); },

  setStatus(e) { this.setData({ status: e.currentTarget.dataset.value }); },
  setMode(e) { this.setData({ mode: e.currentTarget.dataset.value }); },
  setHeroUpgrading(e) { this.setData({ heroUpgrading: e.currentTarget.dataset.value }); },

  fetchPlayerInfo() {
    let tag = this.data.playerTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) {
      tag = '#' + tag;
    }

    this.setData({ loadingPlayer: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: {
        action: 'getPlayer',
        tag: tag
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const player = res.result.data;

          // 计算英雄总级（HOME_VILLAGE）
          let heroTotalLevel = 0;
          const heroes = (player.heroes || []).filter(h => {
            // 有些英雄可能属于 Builder Base
            return h.village === 'home' || !h.village;
          }).map(h => {
            heroTotalLevel += h.level || 0;
            return {
              name: h.name,
              level: h.level,
              maxLevel: h.maxLevel,
              village: h.village
            };
          });

          this.setData({
            playerInfo: {
              name: player.name,
              tag: player.tag,
              townHallLevel: player.townHallLevel,
              trophies: player.trophies,
              warPreference: player.warPreference,
              clan: player.clan ? { name: player.clan.name, tag: player.clan.tag } : null,
              heroes: heroes,
              heroTotalLevel: heroTotalLevel
            },
            verified: null
          });

          wx.showToast({ title: '读取成功', icon: 'success' });
        } else {
          this.handleApiError(res.result);
        }
      },
      fail: (err) => {
        console.error('云函数调用失败:', err);
        wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingPlayer: false });
      }
    });
  },

  verifyPlayer() {
    let tag = this.data.playerTag.trim();
    const token = this.data.apiToken.trim();

    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!token) {
      wx.showToast({ title: '请输入 API Token', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) {
      tag = '#' + tag;
    }

    this.setData({ loadingVerify: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: {
        action: 'verifyToken',
        tag: tag,
        token: token
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const status = res.result.data && res.result.data.status;
          if (status === 'ok' || status === 'OK' || status === 'valid') {
            this.setData({ verified: true });
            wx.showToast({ title: '验证成功', icon: 'success' });
          } else {
            this.setData({ verified: false });
            wx.showToast({ title: '验证失败，但仍可提交报名', icon: 'none' });
          }
        } else {
          this.setData({ verified: false });
          const msg = (res.result && res.result.message) || '验证失败';
          wx.showToast({ title: msg + '，但仍可提交', icon: 'none' });
        }
      },
      fail: (err) => {
        console.error('验证调用失败:', err);
        this.setData({ verified: false });
        wx.showToast({ title: '网络请求失败，但仍可提交', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingVerify: false });
      }
    });
  },

  submitSignup() {
    const clanTag = this.data.clanTag.trim();
    let playerTag = this.data.playerTag.trim();

    if (!clanTag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!playerTag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }

    const formattedClanTag = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
    const formattedPlayerTag = playerTag.startsWith('#') ? playerTag : '#' + playerTag;

    if (!this.data.playerInfo) {
      wx.showModal({
        title: '提示',
        content: '尚未读取玩家资料，确定要提交吗？部分信息将为空。',
        success: (res) => {
          if (res.confirm) {
            this.doSubmit(formattedClanTag, formattedPlayerTag);
          }
        }
      });
      return;
    }

    this.doSubmit(formattedClanTag, formattedPlayerTag);
  },

  doSubmit(clanTag, playerTag) {
    this.setData({ loadingSubmit: true });

    const info = this.data.playerInfo || {};

    wx.cloud.callFunction({
      name: 'signupService',
      data: {
        action: 'submitSignup',
        clanTag: clanTag,
        playerTag: playerTag,
        playerName: info.name || '',
        townHallLevel: info.townHallLevel || 0,
        heroTotalLevel: info.heroTotalLevel || 0,
        heroes: info.heroes || [],
        trophies: info.trophies || 0,
        warPreference: info.warPreference || '',
        status: this.data.status,
        mode: this.data.mode,
        availableTime: this.data.availableTime,
        heroUpgrading: this.data.heroUpgrading,
        note: this.data.note,
        verified: this.data.verified === true
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          wx.showModal({
            title: '提交成功',
            content: '报名信息已保存！',
            showCancel: false,
            confirmText: '好的'
          });
        } else {
          const msg = (res.result && res.result.message) || '提交失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      },
      fail: (err) => {
        console.error('提交失败:', err);
        wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingSubmit: false });
      }
    });
  },

  handleApiError(result) {
    if (!result) {
      wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      return;
    }
    const status = result.status;
    const reason = result.reason || '';
    const msg = result.message || '';

    if (status === 403 && reason === 'invalidIp') {
      wx.showModal({
        title: 'IP 未授权',
        content: 'Clash API Key 绑定 IP 与当前云函数出口 IP 不一致，请检查 Clash API 后台 Allowed IP。',
        showCancel: false
      });
    } else if (status === 403 && reason === 'invalidAuthorization') {
      wx.showModal({
        title: 'API Key 无效',
        content: 'Clash API Key 无效或未配置。',
        showCancel: false
      });
    } else if (status === 404) {
      wx.showToast({ title: '标签不存在或格式错误', icon: 'none' });
    } else if (msg.includes('未配置 COC_API_KEY')) {
      wx.showModal({
        title: '配置错误',
        content: msg,
        showCancel: false
      });
    } else {
      wx.showToast({ title: msg || '请求失败', icon: 'none' });
    }
  }
});
