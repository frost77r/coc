const iconService = require('../../../utils/cocIconService');
var leagueDomain = require('../../../utils/cache/domains/league');
var bindingDomain = require('../../../utils/cache/domains/binding');
var cocDomain = require('../../../utils/cache/domains/coc');

function formatWarLeagueName(name) {
  const map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜联赛 III',
    'Bronze League II': '青铜联赛 II',
    'Bronze League I': '青铜联赛 I',
    'Silver League III': '白银联赛 III',
    'Silver League II': '白银联赛 II',
    'Silver League I': '白银联赛 I',
    'Gold League III': '黄金联赛 III',
    'Gold League II': '黄金联赛 II',
    'Gold League I': '黄金联赛 I',
    'Crystal League III': '水晶联赛 III',
    'Crystal League II': '水晶联赛 II',
    'Crystal League I': '水晶联赛 I',
    'Master League III': '大师联赛 III',
    'Master League II': '大师联赛 II',
    'Master League I': '大师联赛 I',
    'Champion League III': '冠军联赛 III',
    'Champion League II': '冠军联赛 II',
    'Champion League I': '冠军联赛 I',
    'Titan League III': '泰坦联赛 III',
    'Titan League II': '泰坦联赛 II',
    'Titan League I': '泰坦联赛 I',
    'Legend League': '传奇联赛'
  };
  return map[name] || name || '';
}

// 新逻辑：固定联赛意向选项
const LEAGUE_PREF_OPTIONS = [
  { value: 'titan3', label: '泰坦三' },
  { value: 'champion1', label: '冠军一' },
  { value: 'master1', label: '大师一' },
  { value: 'master1_mixed', label: '大师一（混币）' },
  { value: 'arrange', label: '听安排' }
];

// 旧逻辑兼容：根据 preferredClanName 反查 leaguePreference value
function guessLeaguePrefValue(name) {
  if (!name) return 'arrange';
  const map = { '泰坦三': 'titan3', '冠军一': 'champion1', '大师一': 'master1', '大师一（混币）': 'master1_mixed', '听安排': 'arrange' };
  return map[name] || 'arrange';
}

Page({
  data: {
    // 赛事
    event: null,
    loadingEvent: true,
    eventError: false,
    joinCodeInput: '',

    // 步骤
    step: 1, // 1=输入标签, 2=编辑资料, 3=已提交

    // 玩家
    playerTag: '',
    playerInfo: null,
    verified: null,

    // 可编辑字段
    playerName: '',
    townHallLevel: 0,
    heroesForWar: [],
    heroTotalLevel: 0,
    availableHeroTotalLevel: 0,
    currentClanTag: '',
    currentClanName: '',

    darkElixirMatchValue: '',

    // 新逻辑：固定联赛意向
    leaguePreference: '',
    leaguePreferenceText: '',
    leaguePrefOptions: LEAGUE_PREF_OPTIONS,

    // 旧逻辑：根据 event.clans 选择具体联赛部落，当前仅兼容旧数据保留
    preferredClanTag: '',
    preferredClanName: '',
    preferredWarLeagueName: '',
    note: '',

    // 旧逻辑：preferredClanOptions 仅为兼容旧数据保留
    preferredClanOptions: [],

    // 加载
    loadingPlayer: false,
    loadingSubmit: false,
    autoPlayerTried: false,

    // 已绑定账号选择
    boundPlayers: [],
    loadingBoundPlayers: false,
    showBoundPlayerPanel: false,
    selectedBoundPlayerTag: '',

    // 提交结果
    submitResult: null,

    // 部落组
    groupName: '',
    groupId: '',

    // 部落组选择
    groupSelectVisible: false,
    availableGroups: []
  },

  onLoad(options) {
    // 缓存的默认玩家
    const defaultPlayer = wx.getStorageSync('defaultPlayer');
    if (defaultPlayer && defaultPlayer.playerTag) {
      this.setData({ playerTag: defaultPlayer.playerTag });
    }

    // 始终保存 groupId（如果有）
    if (options && options.groupId) {
      wx.setStorageSync('currentGroupId', options.groupId);
      this.setData({ groupId: options.groupId });
    }

    if (options && options.eventId) {
      // 有 eventId：先 verifyAccess，失败则 fallback 到 loadOpenEvent
      this._fallbackGroupId = options.groupId || '';
      this.verifyAccess(options.eventId, options.joinToken, options.joinCode);
    } else if (options && options.joinToken) {
      this.verifyAccess(null, options.joinToken, null);
    } else if (options && options.joinCode) {
      this.verifyAccess(null, null, options.joinCode);
    } else if (this.data.groupId) {
      // 从联盟页进入：直接用 groupId 加载 open 联赛
      this.loadOpenEvent(this.data.groupId);
    } else {
      // 先解析当前部落组，再加载 open 联赛
      this.resolveCurrentGroup();
    }

    // 加载已绑定账号
    this.loadBoundPlayers();
  },

  onPullDownRefresh() {
    this._doRefresh(true);
  },

  _doRefresh(forceRefresh) {
    const opts = forceRefresh ? { forceRefresh: true } : {};

    // 重新加载赛事
    if (this.data.groupId) {
      this.loadOpenEvent(this.data.groupId, opts);
    }

    // 重新加载已绑定账号
    this.loadBoundPlayers(opts);

    // 如果已有玩家信息，重新读取
    if (this.data.playerTag) {
      this.fetchPlayerInfo(opts);
    }
  },

  // ========== 部落组自动解析 ==========

  resolveCurrentGroup() {
    this.setData({ loadingEvent: true, eventError: false });

    // 优先使用 URL options.groupId
    const pages = getCurrentPages();
    const currentPage = pages[pages.length - 1];
    const options = currentPage && currentPage.options ? currentPage.options : {};
    if (options.groupId) {
      wx.setStorageSync('currentGroupId', options.groupId);
      this.setData({ groupId: options.groupId }, () => this.loadOpenEvent(options.groupId));
      return;
    }

    const cachedGroupId = wx.getStorageSync('currentGroupId');
    if (cachedGroupId) {
      this.setData({ groupId: cachedGroupId }, () => this.loadOpenEvent(cachedGroupId));
      return;
    }

    this.loadMyGroupsForSelect();
  },

  loadMyGroupsForSelect() {
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok) {
          this.setData({ event: null, loadingEvent: false, eventError: true });
          return;
        }

        const groups = result.groups || [];
        if (groups.length === 0) {
          this.setData({ event: null, loadingEvent: false, eventError: true });
          wx.showToast({ title: '请先加入部落组', icon: 'none' });
          return;
        }

        if (groups.length === 1) {
          const gid = groups[0].groupId || groups[0]._id;
          wx.setStorageSync('currentGroupId', gid);
          this.setData({ groupId: gid, availableGroups: groups, groupSelectVisible: false }, () => this.loadOpenEvent(gid));
          return;
        }

        // 多个部落组：让用户选择
        this.setData({ loadingEvent: false, availableGroups: groups, groupSelectVisible: true });
      },
      fail: () => {
        this.setData({ event: null, loadingEvent: false, eventError: true });
      }
    });
  },

  selectAvailableGroup(e) {
    const groupId = e.currentTarget.dataset.id;
    if (!groupId) return;
    wx.setStorageSync('currentGroupId', groupId);
    this.setData({ groupId, groupSelectVisible: false }, () => this.loadOpenEvent(groupId));
  },

  // ========== 验证报名入口 ==========

  verifyAccess(eventId, joinToken, joinCode) {
    this.setData({ loadingEvent: true });
    const data = { action: 'verifyJoinAccess' };
    if (eventId) data.eventId = eventId;
    if (joinToken) data.joinToken = joinToken;
    if (joinCode) data.joinCode = joinCode;

    const self = this;
    wx.cloud.callFunction({
      name: 'leagueService',
      data,
      success: (res) => {
        if (res.result && res.result.ok && res.result.event) {
          this.onEventLoaded(res.result.event);
        } else {
          // verifyAccess 失败，如果有 groupId 则 fallback 到 loadOpenEvent
          if (self._fallbackGroupId) {
            self.loadOpenEvent(self._fallbackGroupId);
          } else {
            self.setData({ event: null, loadingEvent: false, eventError: true });
          }
        }
      },
      fail: () => {
        // 网络失败，如果有 groupId 则 fallback 到 loadOpenEvent
        if (self._fallbackGroupId) {
          self.loadOpenEvent(self._fallbackGroupId);
        } else {
          self.setData({ event: null, loadingEvent: false, eventError: true });
        }
      }
    });
  },

  loadOpenEvent(groupId, options) {
    const gid = groupId || this.data.groupId;
    if (!gid) {
      this.setData({ event: null, loadingEvent: false });
      return;
    }
    this.setData({ loadingEvent: true, eventError: false });

    leagueDomain.getOpenEvent(gid, options).then((res) => {
      if (res && res.data) {
        this.onEventLoaded(res.data.event || res.data, gid);
      } else {
        this.setData({ event: null, loadingEvent: false });
      }
      wx.stopPullDownRefresh();
    }).catch(() => {
      this.setData({ event: null, loadingEvent: false, eventError: true });
      wx.stopPullDownRefresh();
    });
  },

  onEventLoaded(evt, fallbackGroupId) {
    // 旧逻辑：根据 event.clans 构建部落选择列表（兼容旧数据）
    const clans = evt.clans || [];
    const displayClans = clans.map(c => ({
      ...c,
      warLeagueNameText: formatWarLeagueName(c.warLeagueName || '')
    }));
    const options = clans.map(c => ({
      clanTag: c.clanTag,
      clanName: c.clanName || c.clanTag,
      warLeagueName: c.warLeagueName || '',
      warLeagueNameText: formatWarLeagueName(c.warLeagueName || '')
    }));
    options.push({ clanTag: '', clanName: '暂不确定，由首领安排', warLeagueName: '', warLeagueNameText: '' });

    this.setData({
      event: { ...evt, clans: displayClans },
      loadingEvent: false,
      groupName: evt.groupName || '',
      groupId: evt.groupId || fallbackGroupId || this.data.groupId,
      // 旧逻辑保留
      preferredClanOptions: options
    }, () => {
      this.loadCurrentPlayerForSignup();
    });
  },

  loadCurrentPlayerForSignup() {
    if (!this.data.event || this.data.loadingPlayer || this.data.playerInfo || this.data.autoPlayerTried) return;

    let tag = (this.data.playerTag || '').trim();
    if (!tag) {
      const players = this.data.boundPlayers || [];
      const defaultPlayer = players.find(p => p.isDefault) || players[0];
      tag = defaultPlayer && defaultPlayer.playerTag ? defaultPlayer.playerTag : '';
      if (tag) {
        this.setData({ playerTag: tag, selectedBoundPlayerTag: tag });
      }
    }

    if (!tag) {
      this.setData({ autoPlayerTried: true, loadingPlayer: false });
      return;
    }

    this.setData({ autoPlayerTried: true }, () => this.fetchPlayerInfo({ silent: true }));
  },

  // ========== 已绑定账号选择 ==========

  loadBoundPlayers(options) {
    this.setData({ loadingBoundPlayers: true });

    bindingDomain.getPlayers(options).then((res) => {
      const players = (res.data || []).map(p => ({
        ...p,
        displayName: p.playerName || p.name || p.playerTag,
        displayTag: p.playerTag || '',
        thText: p.townHallLevel ? 'TH' + p.townHallLevel : '',
        clanText: p.clanName || '暂无部落',
        verifiedText: p.verified ? '已验证' : '未验证'
      }));
      this.setData({ boundPlayers: players }, () => this.loadCurrentPlayerForSignup());
    }).catch((err) => {
      console.error('读取绑定账号失败:', err);
    }).then(() => {
      // finally
      this.setData({ loadingBoundPlayers: false });
    });
  },

  openBoundPlayerPanel() {
    if (this.data.loadingBoundPlayers) return;
    if (!this.data.boundPlayers || this.data.boundPlayers.length === 0) {
      wx.showModal({
        title: '暂无已绑定账号',
        content: '你还没有绑定账号，可以先去村庄页新增账号，或直接手动输入玩家标签报名。',
        confirmText: '知道了',
        showCancel: false
      });
      return;
    }
    this.setData({ showBoundPlayerPanel: true });
  },

  closeBoundPlayerPanel() {
    this.setData({ showBoundPlayerPanel: false });
  },

  selectBoundPlayer(e) {
    const tag = e.currentTarget.dataset.tag;
    if (!tag) return;

    this.setData({
      playerTag: tag,
      selectedBoundPlayerTag: tag,
      showBoundPlayerPanel: false
    }, () => {
      this.fetchPlayerInfo();
    });
  },

  // ========== 报名码输入 ==========

  onJoinCodeInput(e) {
    this.setData({ joinCodeInput: e.detail.value });
  },

  submitJoinCode() {
    const code = this.data.joinCodeInput.trim();
    if (!code) {
      wx.showToast({ title: '请输入报名码', icon: 'none' });
      return;
    }
    this.verifyAccess(null, null, code);
  },

  // ========== 步骤 1：输入玩家标签 ==========

  onPlayerTagInput(e) {
    this.setData({ playerTag: e.detail.value, playerInfo: null, verified: null });
  },

  onTokenInput(e) {
    this.setData({ apiToken: e.detail.value });
  },

  fetchPlayerInfo(options = {}) {
    let tag = this.data.playerTag.trim();
    if (!tag) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    this.setData({ loadingPlayer: true });

    var fetchOpts = {};
    if (options.forceRefresh) fetchOpts.forceRefresh = true;

    cocDomain.getPlayerFull(tag, fetchOpts).then((res) => {
      const player = res.data;
      if (!player) {
        if (options.silent) return;
        wx.showToast({ title: '获取玩家信息失败', icon: 'none' });
        return;
      }

      const heroesForWar = (player.heroes || [])
        .filter(h => h.village === 'home' || !h.village)
        .map(h => ({
          name: h.name,
          nameText: this.getHeroNameText(h.name),
          level: h.level || 0,
          maxLevel: h.maxLevel || 0,
          available: true
        }));
      const heroTotalLevel = heroesForWar.reduce((sum, h) => sum + h.level, 0);

      const currentClanTag = player.clan ? player.clan.tag : '';
      const currentClanName = player.clan ? player.clan.name : '';

      this.setData({
        playerInfo: {
          name: player.name,
          tag: player.tag,
          townHallLevel: player.townHallLevel,
          trophies: null,
          avatarIconUrl: iconService.getLeagueTierIcon(player)
        },
        playerName: player.name,
        townHallLevel: player.townHallLevel,
        heroesForWar,
        heroTotalLevel,
        availableHeroTotalLevel: heroTotalLevel,
        currentClanTag,
        currentClanName,
        step: 2,
        verified: null
      });
      if (options.silent) return;

      wx.showToast({ title: '读取成功', icon: 'success' });
    }).catch(() => {
      if (options.silent) return;
      wx.showToast({ title: '网络请求失败', icon: 'none' });
    }).then(() => {
      // finally
      this.setData({ loadingPlayer: false });
    });
  },

  getHeroNameText(name) {
    const map = {
      'Barbarian King': '蛮王',
      'Archer Queen': '女王',
      'Grand Warden': '咏王',
      'Royal Champion': '闰土',
      'Minion Prince': '王子',
      'Spirit Fox': '灵狐'
    };
    return map[name] || name;
  },

  // ========== 重新读取 ==========

  refetchPlayerInfo() {
    wx.showModal({
      title: '确认',
      content: '重新读取会覆盖当前手动修改的账号信息，是否继续？',
      success: (res) => {
        if (res.confirm) {
          this.fetchPlayerInfo();
        }
      }
    });
  },

  // ========== 步骤 2：编辑字段 ==========

  onPlayerNameInput(e) {
    this.setData({ playerName: e.detail.value });
  },

  onTownHallInput(e) {
    this.setData({ townHallLevel: parseInt(e.detail.value) || 0 });
  },

  onNoteInput(e) {
    this.setData({ note: e.detail.value });
  },

  // 英雄等级修改
  onHeroLevelInput(e) {
    const idx = e.currentTarget.dataset.idx;
    const val = parseInt(e.detail.value) || 0;
    const heroesForWar = this.data.heroesForWar.slice();
    heroesForWar[idx] = { ...heroesForWar[idx], level: val };
    this.recalcHeroTotal(heroesForWar);
  },

  // 英雄出战切换
  toggleHeroAvailable(e) {
    const idx = e.currentTarget.dataset.idx;
    const heroesForWar = this.data.heroesForWar.slice();
    heroesForWar[idx] = { ...heroesForWar[idx], available: !heroesForWar[idx].available };
    this.recalcHeroTotal(heroesForWar);
  },

  recalcHeroTotal(heroesForWar) {
    const heroTotalLevel = heroesForWar.reduce((sum, h) => sum + (h.level || 0), 0);
    const availableHeroTotalLevel = heroesForWar
      .filter(h => h.available !== false)
      .reduce((sum, h) => sum + (h.level || 0), 0);
    this.setData({ heroesForWar, heroTotalLevel, availableHeroTotalLevel });
  },

  // 黑油匹配值
  onDarkElixirMatchValueInput(e) {
    const cleaned = String(e.detail.value || '').replace(/[^\d]/g, '');
    this.setData({ darkElixirMatchValue: cleaned });
  },

  // 新逻辑：固定联赛意向选择
  onLeaguePreferenceChange(e) {
    const value = e.currentTarget.dataset.value;
    const option = LEAGUE_PREF_OPTIONS.find(o => o.value === value);
    this.setData({
      leaguePreference: value,
      leaguePreferenceText: option ? option.label : ''
    });
  },

  // 旧逻辑：根据 event.clans 选择具体联赛部落，当前未使用
  setPreferredClan(e) {
    const tag = e.currentTarget.dataset.tag;
    const name = e.currentTarget.dataset.name;
    const league = e.currentTarget.dataset.league;
    this.setData({
      preferredClanTag: tag,
      preferredClanName: name,
      preferredWarLeagueName: league || ''
    });
  },

  // ========== 提交 ==========

  submitSignup() {
    if (!this.data.playerTag.trim()) {
      wx.showToast({ title: '请输入玩家标签', icon: 'none' });
      return;
    }
    if (!this.data.event) {
      wx.showToast({ title: '当前没有开启的联赛', icon: 'none' });
      return;
    }

    if (!this.data.leaguePreference) {
      wx.showToast({ title: '请选择参加联赛', icon: 'none' });
      return;
    }

    if (!this.data.playerInfo) {
      wx.showModal({
        title: '提示',
        content: '尚未读取玩家资料，确定要提交吗？部分信息将为空。',
        success: (res) => {
          if (res.confirm) this.doSubmit();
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
      eventId: this.data.event._id,
      playerTag,
      manualPlayerName: this.data.playerName,
      manualTownHallLevel: this.data.townHallLevel,
      manualHeroesForWar: this.data.heroesForWar,
      darkElixirMatchValue: this.data.darkElixirMatchValue ? Number(this.data.darkElixirMatchValue) : null,
      // 新逻辑：固定联赛意向
      leaguePreference: this.data.leaguePreference,
      leaguePreferenceText: this.data.leaguePreferenceText,
      // 旧逻辑兼容：preferredClanName 现在保存 leaguePreferenceText
      preferredClanTag: '',
      preferredClanName: this.data.leaguePreferenceText || '听安排',
      preferredWarLeagueName: '',
      note: this.data.note
    };

    // 传递报名入口验证信息
    const evt = this.data.event;
    if (evt.joinToken) data.joinToken = evt.joinToken;
    if (evt.joinCode) data.joinCode = evt.joinCode;

    const apiToken = (this.data.apiToken || '').trim();
    if (apiToken) data.token = apiToken;

    const self = this;
    const eventId = this.data.event._id;

    wx.cloud.callFunction({
      name: 'signupService',
      data,
      success: (res) => {
        if (res.result && res.result.ok) {
          // 失效报名相关缓存
          leagueDomain.invalidateSignupChanged(eventId);

          const r = res.result;
          const submitResult = {
            created: r.created,
            updated: r.updated,
            playerName: r.playerName,
            verified: r.verified,
            matchStatus: r.matchStatus,
            preferredClanName: r.preferredClanName
          };
          self.setData({ step: 3, submitResult });
        } else {
          const msg = (res.result && res.result.message) || '提交失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        self.setData({ loadingSubmit: false });
      }
    });
  },

  // ========== 重新报名 ==========

  resetForm() {
    const defaultPlayer = wx.getStorageSync('defaultPlayer');
    this.setData({
      step: 1,
      playerTag: defaultPlayer && defaultPlayer.playerTag ? defaultPlayer.playerTag : '',
      playerInfo: null,
      verified: null,
      playerName: '',
      townHallLevel: 0,
      heroesForWar: [],
      heroTotalLevel: 0,
      availableHeroTotalLevel: 0,
      currentClanTag: '',
      currentClanName: '',
      darkElixirMatchValue: '',
      leaguePreference: '',
      leaguePreferenceText: '',
      preferredClanTag: '',
      preferredClanName: '',
      preferredWarLeagueName: '',
      note: '',
      submitResult: null,
      autoPlayerTried: false
    }, () => this.loadCurrentPlayerForSignup());
  },

  // ========== 错误处理 ==========

  handleApiError(result) {
    if (!result) {
      wx.showToast({ title: '网络请求失败', icon: 'none' });
      return;
    }
    const status = result.status;
    const reason = result.reason || '';
    const msg = result.message || '';

    if (status === 404) {
      wx.showToast({ title: '标签不存在或格式错误', icon: 'none' });
    } else {
      wx.showToast({ title: msg || '获取玩家信息失败', icon: 'none' });
    }
  }
});
