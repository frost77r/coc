const iconService = require('../../../utils/cocIconService');
var leagueDomain = require('../../../utils/cache/domains/league');
var bindingDomain = require('../../../utils/cache/domains/binding');
var cocDomain = require('../../../utils/cache/domains/coc');

function formatWarLeagueName(name) {
  const map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜联赛 III', 'Bronze League II': '青铜联赛 II', 'Bronze League I': '青铜联赛 I',
    'Silver League III': '白银联赛 III', 'Silver League II': '白银联赛 II', 'Silver League I': '白银联赛 I',
    'Gold League III': '黄金联赛 III', 'Gold League II': '黄金联赛 II', 'Gold League I': '黄金联赛 I',
    'Crystal League III': '水晶联赛 III', 'Crystal League II': '水晶联赛 II', 'Crystal League I': '水晶联赛 I',
    'Master League III': '大师联赛 III', 'Master League II': '大师联赛 II', 'Master League I': '大师联赛 I',
    'Champion League III': '冠军联赛 III', 'Champion League II': '冠军联赛 II', 'Champion League I': '冠军联赛 I',
    'Titan League III': '泰坦联赛 III', 'Titan League II': '泰坦联赛 II', 'Titan League I': '泰坦联赛 I',
    'Legend League': '传奇联赛'
  };
  return map[name] || name || '';
}

function normalizeTag(tag) {
  return (tag || '').trim().toUpperCase();
}

Page({
  data: {
    event: null,
    loadingEvent: true,
    eventError: false,
    joinCodeInput: '',
    groupName: '',
    groupId: '',

    boundPlayers: [],
    loadingBoundPlayers: false,

    signupClanOptions: [],
    signupPages: [],
    currentSignupPageIndex: 0,
    submittedSignups: [],
    loadingMySignups: false,
    submittingPage: false,
    hasExistingSignups: false,
    signupMode: 'create',

    groupSelectVisible: false,
    availableGroups: []
  },

  onLoad(options) {
    iconService.initIconManifest({ backgroundRefresh: true }).catch(err => {
      console.warn('[signup] init icon manifest failed:', err);
    });

    if (options && options.groupId) {
      wx.setStorageSync('currentGroupId', options.groupId);
      this.setData({ groupId: options.groupId });
    }

    if (options && options.eventId) {
      this._fallbackGroupId = options.groupId || '';
      this.verifyAccess(options.eventId, options.joinToken, options.joinCode);
    } else if (options && options.joinToken) {
      this.verifyAccess(null, options.joinToken, null);
    } else if (options && options.joinCode) {
      this.verifyAccess(null, null, options.joinCode);
    } else if (this.data.groupId) {
      this.loadOpenEvent(this.data.groupId);
    } else {
      this.resolveCurrentGroup();
    }
  },

  onPullDownRefresh() {
    this._doRefresh(true);
  },

  _doRefresh() {
    if (this.data.event) {
      // event 已加载，只刷新 signups 和 boundPlayers，避免 onEventLoaded 重复加载子项
      Promise.all([
        this.loadMySignups({ forceRefresh: true }),
        this.loadBoundPlayers({ forceRefresh: true })
      ]).finally(() => {
        wx.stopPullDownRefresh();
      });
    } else if (this.data.groupId) {
      this.loadOpenEvent(this.data.groupId, { forceRefresh: true }).finally(() => {
        wx.stopPullDownRefresh();
      });
    } else {
      wx.stopPullDownRefresh();
    }
  },

  resolveCurrentGroup() {
    this.setData({ loadingEvent: true, eventError: false });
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

  submitJoinCode() {
    const code = this.data.joinCodeInput.trim();
    if (!code) {
      wx.showToast({ title: '请输入报名码', icon: 'none' });
      return;
    }
    this.verifyAccess(null, null, code);
  },

  onJoinCodeInput(e) {
    this.setData({ joinCodeInput: e.detail.value });
  },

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
          self.onEventLoaded(res.result.event);
        } else {
          if (self._fallbackGroupId) {
            self.loadOpenEvent(self._fallbackGroupId);
          } else {
            self.setData({ event: null, loadingEvent: false, eventError: true });
          }
        }
      },
      fail: () => {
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
      return Promise.resolve();
    }
    this.setData({ loadingEvent: true, eventError: false });

    return leagueDomain.getOpenEvent(gid, options).then((res) => {
      if (res && res.data) {
        this.onEventLoaded(res.data.event || res.data, gid);
      } else {
        this.setData({ event: null, loadingEvent: false });
      }
    }).catch(() => {
      this.setData({ event: null, loadingEvent: false, eventError: true });
    });
  },

  onEventLoaded(evt, fallbackGroupId) {
    this.buildSignupClanOptions(evt);
    this.setData({
      event: evt,
      loadingEvent: false,
      groupName: evt.groupName || '',
      groupId: evt.groupId || fallbackGroupId || this.data.groupId
    }, () => {
      this.loadBoundPlayers();
      this.loadMySignups({ forceRefresh: true });
    });
  },

  buildSignupClanOptions(evt) {
    const clans = evt.clans || [];
    const options = clans.map(c => ({
      clanTag: c.clanTag,
      clanName: c.clanName || c.name || c.clanTag,
      clanLevel: c.clanLevel || 0,
      badgeUrl: c.badgeUrl || (c.badgeUrls && (c.badgeUrls.small || c.badgeUrls.medium)) || '',
      warLeagueName: c.warLeagueName || '',
      warLeagueNameText: formatWarLeagueName(c.warLeagueName || ''),
      members: c.members || 0,
      locked: false,
      lockedText: ''
    }));
    this.setData({ signupClanOptions: options }, () => {
      this.updateAllLockStatus();
    });
  },

  // ===== 统一锁定索引 =====
  buildUsageIndex() {
    const index = { playerToPage: {}, playerToClanName: {}, clanToPage: {} };
    this.data.signupPages.forEach(page => {
      if (page.selectedClanTag) {
        index.clanToPage[page.selectedClanTag] = page.id;
      }
      page.selectedPlayerTags.forEach(tag => {
        index.playerToPage[tag] = page.id;
        index.playerToClanName[tag] = page.selectedClanName || '';
      });
    });
    return index;
  },

  updateAllLockStatus() {
    this.updateBoundPlayersLockStatus();
    this.updateClanLockStatus();
  },

  updateClanLockStatus() {
    const page = this.getCurrentSignupPage();
    if (!page) return;
    const usageIndex = this.buildUsageIndex();

    const updatedOptions = this.data.signupClanOptions.map(c => {
      if (c.clanTag === page.selectedClanTag) {
        return { ...c, locked: false, lockedText: '' };
      }
      const ownerPageId = usageIndex.clanToPage[c.clanTag];
      if (ownerPageId && ownerPageId !== page.id) {
        return { ...c, locked: true, lockedText: '该部落已有报名表单，请切换到对应表单修改' };
      }
      return { ...c, locked: false, lockedText: '' };
    });
    this.setData({ signupClanOptions: updatedOptions });
  },

  // ===== 账号列表 =====
  loadBoundPlayers(options) {
    this.setData({ loadingBoundPlayers: true });
    return bindingDomain.getPlayers(options).then((res) => {
      const players = (res.data || []).map(p => ({
        ...p,
        displayName: p.playerName || p.name || p.playerTag,
        displayTag: p.playerTag || '',
        thText: p.townHallLevel ? 'TH' + p.townHallLevel : '',
        clanText: p.clanName || '暂无部落',
        verifiedText: p.verified ? '已验证' : '未验证',
        expLevel: p.expLevel || 0,
        levelBgIconUrl: iconService.getStaticIcon('lv-bg')
      }));
      this.setData({ boundPlayers: players }, () => {
        this.updateBoundPlayersLockStatus();
      });
    }).catch((err) => {
      console.error('读取绑定账号失败:', err);
    }).finally(() => {
      this.setData({ loadingBoundPlayers: false });
    });
  },

  refreshBoundPlayers() {
    this.loadBoundPlayers({ forceRefresh: true });
  },

  // ===== 已有报名 =====
  loadMySignups(options = {}) {
    if (!this.data.event || !this.data.event._id) return Promise.resolve();
    this.setData({ loadingMySignups: true });
    return leagueDomain.getMySignups(this.data.event._id, this.data.groupId, options).then(res => {
      const records = res.data || [];
      this.setData({
        submittedSignups: records,
        hasExistingSignups: records.length > 0,
        signupMode: records.length > 0 ? 'edit' : 'create'
      });
      this.buildSignupPagesFromRecords(records);
    }).catch(err => {
      console.error('获取已有报名失败', err);
    }).finally(() => {
      this.setData({ loadingMySignups: false });
    });
  },

  buildSignupPagesFromRecords(records) {
    if (!records || records.length === 0) {
      const localPages = this.data.signupPages.filter(p => p.status !== 'submitted');
      if (localPages.length === 0 && this.data.signupPages.length === 0) {
        this.setData({ signupPages: [this.createEmptySignupPage()] });
      } else if (localPages.length > 0) {
        this.setData({ signupPages: localPages }, () => {
          this.updateAllLockStatus();
        });
      }
      return;
    }

    const pagesMap = {};

    records.forEach(record => {
      const clanTag = normalizeTag(record.signupClanTag || record.preferredClanTag || '');
      const clanName = record.signupClanName || record.preferredClanName || '';

      let pageKey = '';
      if (clanTag) {
        pageKey = 'TAG_' + clanTag;
      } else if (clanName) {
        pageKey = 'NAME_' + clanName;
      } else {
        pageKey = 'UNASSIGNED';
      }

      if (!pagesMap[pageKey]) {
        pagesMap[pageKey] = {
          id: 'page_' + pageKey + '_' + Date.now(),
          status: 'submitted',
          selectedClanTag: clanTag,
          selectedClanName: clanName,
          selectedClan: this.data.signupClanOptions.find(c => normalizeTag(c.clanTag) === clanTag) || null,
          selectedPlayerTags: [],
          note: record.note || '',
          playerForms: {},
          submitResults: []
        };
      }

      const page = pagesMap[pageKey];
      if (!page.selectedPlayerTags.includes(record.playerTag)) {
        page.selectedPlayerTags.push(record.playerTag);
      }

      let safeTag = record.playerTag.replace('#', 'TAG_');

      page.playerForms[safeTag] = {
        playerTag: record.playerTag,
        playerName: record.playerName,
        townHallLevel: record.townHallLevel,
        currentClanTag: record.currentClanTag,
        currentClanName: record.currentClanName,
        playerInfo: {
          name: record.playerName,
          tag: record.playerTag,
          townHallLevel: record.townHallLevel
        },
        heroesForWar: record.heroesForWar || record.apiHeroesForWar || [],
        heroTotalLevel: record.heroTotalLevel || record.apiHeroTotalLevel || 0,
        availableHeroTotalLevel: record.availableHeroTotalLevel || record.heroTotalLevel || 0,
        darkElixirMatchValue: record.darkElixirMatchValue != null ? String(record.darkElixirMatchValue) : '',
        heroConfig: record.heroConfig || '',
        loaded: true,
        fromRecord: true,
        signupRecordId: record._id
      };
    });

    const pages = Object.values(pagesMap);

    // 保留本地未提交的 editing pages
    const localPages = this.data.signupPages.filter(p => p.status !== 'submitted');
    const finalPages = [...pages, ...localPages];

    if (finalPages.length === 0) {
      finalPages.push(this.createEmptySignupPage());
    }

    let nextIndex = this.data.currentSignupPageIndex;
    if (nextIndex >= finalPages.length) {
      nextIndex = finalPages.length - 1;
    }

    this.setData({
      signupPages: finalPages,
      currentSignupPageIndex: Math.max(0, nextIndex)
    }, () => {
      this.updateAllLockStatus();
    });
  },

  createEmptySignupPage() {
    return {
      id: 'local_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      status: 'editing',
      selectedClanTag: '',
      selectedClanName: '',
      selectedClan: null,
      selectedPlayerTags: [],
      note: '',
      playerForms: {},
      submitResults: []
    };
  },

  getCurrentSignupPage() {
    return this.data.signupPages[this.data.currentSignupPageIndex];
  },

  findSignupPageIndexById(pageId) {
    return this.data.signupPages.findIndex(p => p.id === pageId);
  },

  setCurrentSignupPagePatch(patch) {
    const pageKey = `signupPages[${this.data.currentSignupPageIndex}]`;
    const dataToSet = {};
    for (let k in patch) {
      dataToSet[`${pageKey}.${k}`] = patch[k];
    }
    this.setData(dataToSet, () => {
      if (patch.selectedPlayerTags !== undefined || patch.selectedClanTag !== undefined) {
        this.updateAllLockStatus();
      }
    });
  },

  // ===== 页面切换 =====
  switchSignupPage(e) {
    const index = parseInt(e.currentTarget.dataset.index);
    if (isNaN(index) || index < 0 || index >= this.data.signupPages.length) return;
    this.setData({ currentSignupPageIndex: index }, () => {
      this.updateAllLockStatus();
    });
  },

  addSignupPage() {
    const pages = this.data.signupPages;
    const usedTags = new Set();
    pages.forEach(p => p.selectedPlayerTags.forEach(t => usedTags.add(t)));
    if (usedTags.size >= this.data.boundPlayers.length && this.data.boundPlayers.length > 0) {
      wx.showToast({ title: '所有账号都已报名', icon: 'none' });
      return;
    }

    const newPage = this.createEmptySignupPage();
    this.setData({
      signupPages: [...pages, newPage],
      currentSignupPageIndex: pages.length
    }, () => {
      this.updateAllLockStatus();
    });
  },

  removeCurrentSignupPage() {
    const page = this.getCurrentSignupPage();
    if (page.status === 'submitted') {
      wx.showToast({ title: '已提交的报名不能直接删除', icon: 'none' });
      return;
    }
    const pages = this.data.signupPages;
    pages.splice(this.data.currentSignupPageIndex, 1);

    let nextIndex = this.data.currentSignupPageIndex;
    if (pages.length === 0) {
      pages.push(this.createEmptySignupPage());
      nextIndex = 0;
    } else if (nextIndex >= pages.length) {
      nextIndex = pages.length - 1;
    }

    this.setData({
      signupPages: pages,
      currentSignupPageIndex: nextIndex
    }, () => {
      this.updateAllLockStatus();
    });
  },

  // ===== 部落选择 =====
  selectClanForCurrentPage(e) {
    const clanTag = e.currentTarget.dataset.tag;
    const clan = this.data.signupClanOptions.find(c => c.clanTag === clanTag);
    if (!clan) return;

    const usageIndex = this.buildUsageIndex();
    const page = this.getCurrentSignupPage();
    const ownerPageId = usageIndex.clanToPage[clanTag];
    if (ownerPageId && ownerPageId !== page.id) {
      wx.showToast({ title: '该部落已有报名表单，请切换到对应表单修改', icon: 'none' });
      return;
    }

    this.setCurrentSignupPagePatch({
      selectedClanTag: clan.clanTag,
      selectedClanName: clan.clanName,
      selectedClan: clan
    });
  },

  // ===== 账号锁定检查 =====
  isPlayerLocked(playerTag, currentPageId) {
    const usageIndex = this.buildUsageIndex();

    // 在当前 page 中，永远不锁定
    const currentPage = this.data.signupPages.find(p => p.id === currentPageId);
    if (currentPage && currentPage.selectedPlayerTags.includes(playerTag)) {
      return { locked: false, text: '' };
    }

    // 在其他 page 中，锁定
    const ownerPageId = usageIndex.playerToPage[playerTag];
    if (ownerPageId && ownerPageId !== currentPageId) {
      return { locked: true, text: '已报名：' + (usageIndex.playerToClanName[playerTag] || '未知部落') };
    }

    // 在 submittedSignups 中，且不在任何 signupPage 中，锁定
    const submitted = this.data.submittedSignups.find(s => s.playerTag === playerTag);
    if (submitted) {
      let foundInAnyPage = false;
      for (let p of this.data.signupPages) {
        if (p.selectedPlayerTags.includes(playerTag)) {
          foundInAnyPage = true;
          break;
        }
      }
      if (!foundInAnyPage) {
        return { locked: true, text: '已报名：' + (submitted.signupClanName || submitted.preferredClanName || '') };
      }
    }

    return { locked: false, text: '' };
  },

  updateBoundPlayersLockStatus() {
    const page = this.getCurrentSignupPage();
    if (!page) return;
    const players = this.data.boundPlayers.map(p => {
      const lockInfo = this.isPlayerLocked(p.playerTag, page.id);

      let fromRecord = false;
      let assigned = false;
      const submitted = this.data.submittedSignups.find(s => s.playerTag === p.playerTag);
      if (submitted) {
        fromRecord = true;
        assigned = !!(submitted.assignedClanTag || submitted.assignedClanName);
      }

      return {
        ...p,
        locked: lockInfo.locked,
        lockedText: lockInfo.text,
        selected: page.selectedPlayerTags.includes(p.playerTag),
        fromRecord: fromRecord,
        assigned: assigned
      };
    });
    this.setData({ boundPlayers: players });
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  // ===== 账号选择 =====
  togglePlayerForCurrentPage(e) {
    const tag = e.currentTarget.dataset.tag;
    const page = this.getCurrentSignupPage();
    if (!page) return;

    // 已提交 page 中，已报名的账号不能通过勾选取消
    if (page.status === 'submitted' && page.selectedPlayerTags.includes(tag)) {
      let safeTag = tag.replace('#', 'TAG_');
      if (page.playerForms[safeTag] && page.playerForms[safeTag].fromRecord) {
        wx.showToast({ title: '已报名账号不能直接取消，请使用"取消报名"按钮', icon: 'none' });
        return;
      }
    }

    const lockInfo = this.isPlayerLocked(tag, page.id);
    if (lockInfo.locked) {
      wx.showToast({ title: lockInfo.text, icon: 'none' });
      return;
    }

    const selected = [...page.selectedPlayerTags];
    const index = selected.indexOf(tag);
    if (index > -1) {
      selected.splice(index, 1);
      this.setCurrentSignupPagePatch({ selectedPlayerTags: selected });
    } else {
      selected.push(tag);
      this.setCurrentSignupPagePatch({ selectedPlayerTags: selected });

      let safeTag = tag.replace('#', 'TAG_');
      if (!page.playerForms[safeTag] || !page.playerForms[safeTag].loaded) {
        this.loadPlayerFormForPage(page.id, tag);
      }
    }
  },

  // ===== 异步加载账号详情 —— 基于 pageId 查找 pageIndex =====
  loadPlayerFormForPage(pageId, playerTag, options = {}) {
    let safeTag = playerTag.replace('#', 'TAG_');

    let pageIndex = this.findSignupPageIndexById(pageId);
    if (pageIndex < 0) return;

    const path = `signupPages[${pageIndex}].playerForms.${safeTag}`;
    this.setData({ [`${path}.loadingPlayer`]: true });

    cocDomain.getPlayerFull(playerTag, { forceRefresh: !!options.forceRefresh }).then(res => {
      const r = res && res.data;
      const p = r && (r.data || r.player || r);
      if (!p || !p.tag) throw new Error('Not found');

      const latestPageIndex = this.findSignupPageIndexById(pageId);
      if (latestPageIndex < 0) return;

      const latestPath = `signupPages[${latestPageIndex}].playerForms.${safeTag}`;

      const heroesForWar = (p.heroes || [])
        .filter(h => h.village === 'home' || !h.village)
        .map(h => ({
          name: h.name,
          nameText: this.getHeroNameText(h.name),
          level: h.level || 0,
          maxLevel: h.maxLevel || 0,
          available: true
        }));
      const heroTotalLevel = heroesForWar.reduce((sum, h) => sum + h.level, 0);
      const effectivePlayerTag = p.tag || playerTag;

      const currentPage = this.data.signupPages[latestPageIndex];
      const existingForm = currentPage && currentPage.playerForms[safeTag];

      this.setData({
        [`${latestPath}.playerTag`]: effectivePlayerTag,
        [`${latestPath}.playerName`]: p.name || '',
        [`${latestPath}.townHallLevel`]: p.townHallLevel || 0,
        [`${latestPath}.currentClanTag`]: p.clan && p.clan.tag ? p.clan.tag : '',
        [`${latestPath}.currentClanName`]: p.clan && p.clan.name ? p.clan.name : '',
        [`${latestPath}.playerInfo`]: {
          name: p.name || '',
          tag: effectivePlayerTag,
          townHallLevel: p.townHallLevel || 0,
          avatarIconUrl: iconService.getLeagueTierIcon(p)
        },
        [`${latestPath}.heroesForWar`]: heroesForWar,
        [`${latestPath}.heroTotalLevel`]: heroTotalLevel,
        [`${latestPath}.availableHeroTotalLevel`]: heroTotalLevel,
        [`${latestPath}.darkElixirMatchValue`]: (existingForm && existingForm.darkElixirMatchValue) || '',
        [`${latestPath}.heroConfig`]: (existingForm && existingForm.heroConfig) || '',
        [`${latestPath}.loaded`]: true,
        [`${latestPath}.error`]: false
      });
    }).catch(err => {
      const latestPageIndex = this.findSignupPageIndexById(pageId);
      if (latestPageIndex < 0) return;
      const latestPath = `signupPages[${latestPageIndex}].playerForms.${safeTag}`;
      this.setData({ [`${latestPath}.error`]: true });
      if (!options.silent) wx.showToast({ title: '加载玩家失败', icon: 'none' });
    }).finally(() => {
      const latestPageIndex = this.findSignupPageIndexById(pageId);
      if (latestPageIndex < 0) return;
      const latestPath = `signupPages[${latestPageIndex}].playerForms.${safeTag}`;
      this.setData({ [`${latestPath}.loadingPlayer`]: false });
    });
  },

  retryLoadPlayerForm(e) {
    const pageId = e.currentTarget.dataset.pageId;
    const playerTag = e.currentTarget.dataset.playerTag;
    this.loadPlayerFormForPage(pageId, playerTag);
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

  onHeroLevelInputForPlayer(e) {
    const { tag, idx } = e.currentTarget.dataset;
    let safeTag = tag.replace('#', 'TAG_');
    const val = parseInt(e.detail.value) || 0;

    const page = this.getCurrentSignupPage();
    const form = page.playerForms[safeTag];
    if (!form) return;

    const heroesForWar = form.heroesForWar.slice();
    heroesForWar[idx] = { ...heroesForWar[idx], level: val };

    const heroTotalLevel = heroesForWar.reduce((sum, h) => sum + (h.level || 0), 0);
    const availableHeroTotalLevel = heroesForWar
      .filter(h => h.available !== false)
      .reduce((sum, h) => sum + (h.level || 0), 0);

    this.setData({
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.heroesForWar`]: heroesForWar,
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.heroTotalLevel`]: heroTotalLevel,
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.availableHeroTotalLevel`]: availableHeroTotalLevel
    });
  },

  toggleHeroAvailableForPlayer(e) {
    const { tag, idx } = e.currentTarget.dataset;
    let safeTag = tag.replace('#', 'TAG_');

    const page = this.getCurrentSignupPage();
    const form = page.playerForms[safeTag];
    if (!form) return;

    const heroesForWar = form.heroesForWar.slice();
    heroesForWar[idx] = { ...heroesForWar[idx], available: !heroesForWar[idx].available };

    const availableHeroTotalLevel = heroesForWar
      .filter(h => h.available !== false)
      .reduce((sum, h) => sum + (h.level || 0), 0);

    this.setData({
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.heroesForWar`]: heroesForWar,
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.availableHeroTotalLevel`]: availableHeroTotalLevel
    });
  },

  onPlayerMatchValueInput(e) {
    const { tag } = e.currentTarget.dataset;
    let safeTag = tag.replace('#', 'TAG_');
    const cleaned = String(e.detail.value || '').replace(/[^\d]/g, '');
    this.setData({
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.darkElixirMatchValue`]: cleaned
    });
  },

  onHeroConfigInput(e) {
    const { tag } = e.currentTarget.dataset;
    let safeTag = tag.replace('#', 'TAG_');
    this.setData({
      [`signupPages[${this.data.currentSignupPageIndex}].playerForms.${safeTag}.heroConfig`]: e.detail.value
    });
  },

  onPageNoteInput(e) {
    this.setCurrentSignupPagePatch({ note: e.detail.value });
  },

  onTokenInput(e) {
    this.setCurrentSignupPagePatch({ apiToken: e.detail.value });
  },

  // ===== 提交 =====
  async submitCurrentSignupPage() {
    if (this.data.submittingPage) return;

    const page = this.getCurrentSignupPage();
    if (!page) return;

    if (!this.data.event) {
      wx.showToast({ title: '联赛信息未加载', icon: 'none' });
      return;
    }
    if (this.data.event.status !== 'open') {
      wx.showToast({ title: '当前报名已关闭', icon: 'none' });
      return;
    }
    if (!page.selectedClanTag && this.data.signupClanOptions.length > 0) {
      wx.showToast({ title: '请选择报名部落', icon: 'none' });
      return;
    }
    if (!page.selectedPlayerTags || page.selectedPlayerTags.length === 0) {
      wx.showToast({ title: '请选择至少一个账号', icon: 'none' });
      return;
    }

    // 校验每个账号：加载状态 + 匹配值
    for (let tag of page.selectedPlayerTags) {
      let safeTag = tag.replace('#', 'TAG_');
      let form = page.playerForms[safeTag];
      if (!form || !form.loaded) {
        wx.showToast({ title: `账号 ${tag} 尚未加载完成`, icon: 'none' });
        return;
      }
      if (!form.darkElixirMatchValue && form.darkElixirMatchValue !== 0) {
        wx.showToast({ title: `请填写 ${form.playerName || tag} 的匹配值`, icon: 'none' });
        return;
      }
      const matchVal = Number(form.darkElixirMatchValue);
      if (isNaN(matchVal)) {
        wx.showToast({ title: `${form.playerName || tag} 的匹配值格式不正确`, icon: 'none' });
        return;
      }
    }

    this.setData({ submittingPage: true });

    let allSuccess = true;
    const submitResults = [];

    // 只提交当前选中的账号（不自动删除任何账号）
    for (let tag of page.selectedPlayerTags) {
      const res = await this.doSubmitOnePlayer(page, tag);
      submitResults.push(res);
      if (!res.ok) allSuccess = false;
    }

    // 保存结果到当前 page
    this.setCurrentSignupPagePatch({
      submitResults: submitResults,
      status: allSuccess ? 'submitted' : page.status
    });

    // 立即失效缓存并重新加载
    leagueDomain.invalidateAfterSignupSubmit(this.data.event._id);
    await this.loadMySignups({ forceRefresh: true });

    this.showSubmitResultModal(submitResults, allSuccess);
    this.setData({ submittingPage: false });
  },

  // ===== 取消报名（显式按钮触发） =====
  cancelSignupPlayer(e) {
    const tag = e.currentTarget.dataset.tag;
    const page = this.getCurrentSignupPage();
    if (!page) return;

    let safeTag = tag.replace('#', 'TAG_');
    const form = page.playerForms[safeTag];
    const playerName = (form && form.playerName) || tag;

    const submitted = this.data.submittedSignups.find(s => s.playerTag === tag);
    const isAssigned = submitted && (submitted.assignedClanTag || submitted.assignedClanName);

    let content = `确定要取消 ${playerName} 的报名吗？`;
    if (isAssigned) {
      content = `该账号可能已被首领分配，取消后会影响名单，确定要取消 ${playerName} 的报名吗？`;
    }

    wx.showModal({
      title: '取消报名',
      content: content,
      confirmText: '确定取消',
      confirmColor: '#DC2626',
      success: (res) => {
        if (res.confirm) {
          this.doCancelSignupPlayer(tag);
        }
      }
    });
  },

  async doCancelSignupPlayer(playerTag) {
    wx.showLoading({ title: '取消中...' });
    try {
      const res = await wx.cloud.callFunction({
        name: 'signupService',
        data: {
          action: 'deleteSignup',
          eventId: this.data.event._id,
          playerTag: playerTag
        }
      });
      wx.hideLoading();

      if (res.result && res.result.ok) {
        wx.showToast({ title: '已取消报名', icon: 'success' });
        leagueDomain.invalidateAfterSignupSubmit(this.data.event._id);
        await this.loadMySignups({ forceRefresh: true });
        this.updateAllLockStatus();
      } else {
        wx.showToast({ title: res.result.message || '取消失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '取消请求失败', icon: 'none' });
    }
  },

  showSubmitResultModal(results, allSuccess) {
    const successCount = results.filter(r => r.ok).length;
    const failCount = results.filter(r => !r.ok).length;

    let content = '';
    if (allSuccess) {
      content = `全部提交成功！共 ${successCount} 个账号`;
    } else {
      content = `提交完成：成功 ${successCount} 个，失败 ${failCount} 个`;
      const failResults = results.filter(r => !r.ok);
      if (failResults.length > 0) {
        content += '\n\n失败详情：';
        failResults.forEach(r => {
          content += `\n• ${r.playerName || r.playerTag}：${r.message}`;
        });
      }
    }

    wx.showModal({
      title: allSuccess ? '提交成功' : '部分失败',
      content: content,
      showCancel: false,
      confirmText: '确定',
      confirmColor: '#4A90E2'
    });
  },

  async doSubmitOnePlayer(page, playerTag) {
    let safeTag = playerTag.replace('#', 'TAG_');
    let form = page.playerForms[safeTag];
    if (!form) return { ok: false, playerTag, message: '表单数据丢失' };

    const effectivePlayerTag = form.playerTag || playerTag;

    const data = {
      action: 'submitSignup',
      eventId: this.data.event._id,
      playerTag: effectivePlayerTag,
      manualPlayerName: form.playerName,
      manualTownHallLevel: form.townHallLevel,
      manualHeroesForWar: form.heroesForWar,
      darkElixirMatchValue: form.darkElixirMatchValue ? Number(form.darkElixirMatchValue) : null,
      heroConfig: form.heroConfig || '',

      signupClanTag: page.selectedClanTag,
      signupClanName: page.selectedClanName,
      preferredClanTag: page.selectedClanTag,
      preferredClanName: page.selectedClanName,
      preferredWarLeagueName: page.selectedClan ? page.selectedClan.warLeagueName : '',

      note: page.note,
      token: page.apiToken
    };

    const evt = this.data.event;
    if (evt.joinToken) data.joinToken = evt.joinToken;
    if (evt.joinCode) data.joinCode = evt.joinCode;

    try {
      const res = await wx.cloud.callFunction({ name: 'signupService', data });
      if (res.result && res.result.ok) {
        return { ok: true, playerTag, playerName: form.playerName, message: res.result.updated ? '更新成功' : '报名成功' };
      } else {
        return { ok: false, playerTag, playerName: form.playerName, message: res.result.message || '失败' };
      }
    } catch (err) {
      return { ok: false, playerTag, playerName: form.playerName, message: '网络请求失败' };
    }
  },

  goPrevSignupPage() {
    if (this.data.currentSignupPageIndex > 0) {
      this.switchSignupPage({ currentTarget: { dataset: { index: this.data.currentSignupPageIndex - 1 } } });
    }
  },

  goNextSignupPage() {
    if (this.data.currentSignupPageIndex < this.data.signupPages.length - 1) {
      this.switchSignupPage({ currentTarget: { dataset: { index: this.data.currentSignupPageIndex + 1 } } });
    }
  },

  onShareAppMessage() {
    const evt = this.data.event;
    return {
      title: evt ? `邀请你报名：${evt.title}` : '部落联赛报名',
      path: `/pages/league/signup/signup?groupId=${this.data.groupId}&eventId=${evt ? evt._id : ''}`
    };
  }
});
