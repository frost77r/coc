Page({
  data: {
    // 赛事选择
    events: [],
    selectedEventId: '',
    selectedEvent: null,
    loadingEvents: false,
    eventsError: false,

    // 降级：手动输入部落标签
    useManualClanTag: false,
    clanTag: '',

    // 玩家信息
    playerTag: '',
    apiToken: '',
    playerInfo: null,
    verified: null,

    // 报名表单
    status: '报名',
    mode: '都可以',
    availableTime: '',
    heroUpgrading: '否',
    note: '',

    // 加载状态
    loadingPlayer: false,
    loadingVerify: false,
    loadingSubmit: false
  },

  onLoad() {
    // 加载缓存的默认玩家
    const defaultPlayer = wx.getStorageSync('defaultPlayer');
    if (defaultPlayer && defaultPlayer.playerTag) {
      this.setData({ playerTag: defaultPlayer.playerTag });
    }
    this.loadEvents();
  },

  // ========== 赛事加载 ==========

  loadEvents() {
    this.setData({ loadingEvents: true, eventsError: false });

    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'listOpenEvents' },
      success: (res) => {
        if (res.result && res.result.ok) {
          const events = res.result.events || [];
          this.setData({ events, loadingEvents: false });
        } else {
          this.setData({ events: [], loadingEvents: false, eventsError: true });
        }
      },
      fail: () => {
        this.setData({ events: [], loadingEvents: false, eventsError: true });
      }
    });
  },

  // ========== 赛事选择 ==========

  onEventSelect(e) {
    const id = e.currentTarget.dataset.id;
    const event = this.data.events.find(ev => ev._id === id) || null;
    this.setData({
      selectedEventId: id,
      selectedEvent: event,
      playerInfo: null,
      verified: null
    });
  },

  // ========== 降级：手动输入 ==========

  toggleManualClanTag() {
    this.setData({ useManualClanTag: !this.data.useManualClanTag });
  },

  onClanTagInput(e) {
    this.setData({ clanTag: e.detail.value });
  },

  // ========== 玩家信息 ==========

  onPlayerTagInput(e) {
    this.setData({ playerTag: e.detail.value, playerInfo: null, verified: null });
  },

  onTokenInput(e) {
    this.setData({ apiToken: e.detail.value });
  },

  onAvailableTimeInput(e) {
    this.setData({ availableTime: e.detail.value });
  },

  onNoteInput(e) {
    this.setData({ note: e.detail.value });
  },

  setStatus(e) {
    this.setData({ status: e.currentTarget.dataset.value });
  },

  setMode(e) {
    this.setData({ mode: e.currentTarget.dataset.value });
  },

  setHeroUpgrading(e) {
    this.setData({ heroUpgrading: e.currentTarget.dataset.value });
  },

  fetchPlayerInfo() {
    let tag = this.data.playerTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingPlayer: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getPlayer', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const player = res.result.data;
          let heroTotalLevel = 0;
          const heroes = (player.heroes || []).filter(h => {
            return h.village === 'home' || !h.village;
          }).map(h => {
            heroTotalLevel += h.level || 0;
            return { name: h.name, level: h.level, maxLevel: h.maxLevel, village: h.village };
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
      fail: () => {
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
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingVerify: true });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'verifyToken', tag: tag, token: token },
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
      fail: () => {
        this.setData({ verified: false });
        wx.showToast({ title: '网络请求失败，但仍可提交', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingVerify: false });
      }
    });
  },

  // ========== 提交报名 ==========

  submitSignup() {
    const hasEvent = !!this.data.selectedEventId;
    const hasManualClan = this.data.useManualClanTag && this.data.clanTag.trim();
    let playerTag = this.data.playerTag.trim();

    if (!hasEvent && !hasManualClan) {
      wx.showToast({ title: '请选择赛事或输入部落标签', icon: 'none' });
      return;
    }
    if (!playerTag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }

    if (!this.data.playerInfo) {
      wx.showModal({
        title: '提示',
        content: '尚未读取玩家资料，确定要提交吗？部分信息将为空。',
        success: (res) => {
          if (res.confirm) {
            this.doSubmit();
          }
        }
      });
      return;
    }

    this.doSubmit();
  },

  doSubmit() {
    this.setData({ loadingSubmit: true });

    let playerTag = this.data.playerTag.trim();
    if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;

    const data = {
      action: 'submitSignup',
      playerTag: playerTag,
      status: this.data.status,
      mode: this.data.mode,
      availableTime: this.data.availableTime,
      heroUpgrading: this.data.heroUpgrading,
      note: this.data.note
    };

    // 赛事报名 vs 旧版报名
    if (this.data.selectedEventId) {
      data.eventId = this.data.selectedEventId;
    } else {
      const clanTag = this.data.clanTag.trim();
      data.clanTag = clanTag.startsWith('#') ? clanTag : '#' + clanTag;
    }

    // 仅当用户填写了 token 时才传
    const token = this.data.apiToken.trim();
    if (token) {
      data.token = token;
    }

    wx.cloud.callFunction({
      name: 'signupService',
      data: data,
      success: (res) => {
        if (res.result && res.result.ok) {
          const playerName = res.result.playerName || '';
          const verified = res.result.verified;
          const msg = verified ? `${playerName} 报名并验证成功` : `${playerName} 报名成功`;
          wx.showModal({
            title: '提交成功',
            content: msg,
            showCancel: false,
            confirmText: '好的'
          });
        } else {
          const msg = (res.result && res.result.message) || '提交失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingSubmit: false });
      }
    });
  },

  // ========== 错误处理 ==========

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
        content: '代理服务器 IP 未添加到 Clash API 白名单，请联系管理员。',
        showCancel: false
      });
    } else if (status === 403 && reason === 'invalidAuthorization') {
      wx.showModal({
        title: 'API 访问失败',
        content: 'Clash API 访问被拒绝，请联系管理员检查代理配置。',
        showCancel: false
      });
    } else if (status === 404) {
      wx.showToast({ title: '标签不存在或格式错误', icon: 'none' });
    } else if (msg.includes('COC_PROXY_BASE_URL')) {
      wx.showModal({
        title: '配置错误',
        content: '代理服务未配置，请联系管理员。',
        showCancel: false
      });
    } else {
      wx.showToast({ title: msg || 'Clash API 访问失败', icon: 'none' });
    }
  }
});
