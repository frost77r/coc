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
    if (cached) this.setData({ clanTag: cached });
    const defaultPlayer = wx.getStorageSync('defaultPlayer');
    if (defaultPlayer && defaultPlayer.playerTag) {
      this.setData({ playerTag: defaultPlayer.playerTag });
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

  // 前端预览玩家资料（仅用于展示，提交时由服务端重新获取）
  fetchPlayerInfo() {
    let tag = this.data.playerTag.trim();
    if (!tag) { wx.showToast({ title: '请输入玩家标签', icon: 'none' }); return; }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingPlayer: true });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getPlayer', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const player = res.result.data;
          let heroTotalLevel = 0;
          const heroes = (player.heroes || []).filter(h => h.village === 'home' || !h.village).map(h => {
            heroTotalLevel += h.level || 0;
            return { name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village };
          });
          this.setData({
            playerInfo: {
              name: player.name, tag: player.tag, townHallLevel: player.townHallLevel,
              trophies: player.trophies, warPreference: player.warPreference,
              clan: player.clan ? { name: player.clan.name, tag: player.clan.tag } : null,
              heroes: heroes, heroTotalLevel: heroTotalLevel
            },
            verified: null
          });
          wx.showToast({ title: '读取成功', icon: 'success' });
        } else {
          this.handleApiError(res.result);
        }
      },
      fail: () => { wx.showToast({ title: '网络请求失败', icon: 'none' }); },
      complete: () => { this.setData({ loadingPlayer: false }); }
    });
  },

  // 前端验证身份（仅用于展示，提交时由服务端重新验证）
  verifyPlayer() {
    let tag = this.data.playerTag.trim();
    const token = this.data.apiToken.trim();
    if (!tag) { wx.showToast({ title: '请输入玩家标签', icon: 'none' }); return; }
    if (!token) { wx.showToast({ title: '请输入 API Token', icon: 'none' }); return; }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingVerify: true });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'verifyToken', tag: tag, token: token },
      success: (res) => {
        if (res.result && res.result.ok) {
          const s = res.result.data && res.result.data.status;
          if (s === 'ok' || s === 'OK' || s === 'valid') {
            this.setData({ verified: true });
            wx.showToast({ title: '验证成功', icon: 'success' });
          } else {
            this.setData({ verified: false });
            wx.showToast({ title: '验证失败，但仍可提交', icon: 'none' });
          }
        } else {
          this.setData({ verified: false });
          wx.showToast({ title: '验证失败，但仍可提交', icon: 'none' });
        }
      },
      fail: () => { this.setData({ verified: false }); wx.showToast({ title: '网络请求失败', icon: 'none' }); },
      complete: () => { this.setData({ loadingVerify: false }); }
    });
  },

  submitSignup() {
    const clanTag = this.data.clanTag.trim();
    let playerTag = this.data.playerTag.trim();
    if (!clanTag) { wx.showToast({ title: '请输入部落标签', icon: 'none' }); return; }
    if (!playerTag) { wx.showToast({ title: '请输入玩家标签', icon: 'none' }); return; }

    const formattedClanTag = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
    const formattedPlayerTag = playerTag.startsWith('#') ? playerTag : '#' + playerTag;

    if (!this.data.playerInfo) {
      wx.showModal({
        title: '提示', content: '尚未读取玩家资料，确定要提交吗？',
        success: (res) => { if (res.confirm) this.doSubmit(formattedClanTag, formattedPlayerTag); }
      });
      return;
    }
    this.doSubmit(formattedClanTag, formattedPlayerTag);
  },

  doSubmit(clanTag, playerTag) {
    this.setData({ loadingSubmit: true });

    // 只提交客户端可信字段，玩家数据和验证由服务端处理
    const payload = {
      action: 'submitSignup',
      clanTag: clanTag,
      playerTag: playerTag,
      status: this.data.status,
      mode: this.data.mode,
      availableTime: this.data.availableTime,
      heroUpgrading: this.data.heroUpgrading,
      note: this.data.note
    };

    // 如果有 token，传给服务端做身份验证
    if (this.data.apiToken && this.data.apiToken.trim()) {
      payload.token = this.data.apiToken.trim();
    }

    wx.cloud.callFunction({
      name: 'signupService',
      data: payload,
      success: (res) => {
        if (res.result && res.result.ok) {
          const name = res.result.playerName || '';
          const vText = res.result.verified ? '（身份已验证）' : '';
          wx.showModal({
            title: '提交成功',
            content: '报名信息已保存' + (name ? '：' + name : '') + vText,
            showCancel: false, confirmText: '好的'
          });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '提交失败', icon: 'none' });
        }
      },
      fail: () => { wx.showToast({ title: '网络请求失败', icon: 'none' }); },
      complete: () => { this.setData({ loadingSubmit: false }); }
    });
  },

  handleApiError(result) {
    if (!result) { wx.showToast({ title: '网络请求失败', icon: 'none' }); return; }
    if (result.status === 404) { wx.showToast({ title: '标签不存在或格式错误', icon: 'none' }); }
    else { wx.showToast({ title: result.message || '请求失败', icon: 'none' }); }
  }
});
