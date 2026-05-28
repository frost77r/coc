// utils
const { formatRole, getClanBadgeUrl, formatCocTime } = require('../../../utils/cocFormat');
const { DEFAULT_CLAN, SELECTED_CLAN_TAG } = require('../../../utils/storageKeys');
const cache = require('../../../utils/cache');
const { formatClanType, formatWarFrequency, formatBoolean, formatApiReason } = require('../../../utils/cocI18n');

// 标准化部落数据（添加翻译字段）
function normalizeClanData(clan) {
  if (!clan) return null;
  return {
    ...clan,
    warFrequencyText: formatWarFrequency(clan.warFrequency),
    typeText: formatClanType(clan.type)
  };
}

Page({
  data: {
    loading: true,
    error: null,
    hasClan: false,
    clanTag: '',

    // 部落数据
    clan: null,
    clanBadgeUrl: '',
    clanUpdatedAt: '',
    clanCacheAge: '',
    clanDataSource: '',

    // 成员
    members: [],
    memberSort: 'trophies',
    memberSearch: '',
    membersUpdatedAt: '',
    membersCacheAge: '',
    membersDataSource: '',

    // 都城突袭
    capitalRaids: [],
    capitalUpdatedAt: '',
    capitalCacheAge: '',
    capitalDataSource: '',

    // 折叠
    collapseLabels: true,
    collapseCapital: true,
    collapseMembers: true,
    // collapseRawJson: true,

    // JSON（开发调试用，暂不展示）
    // rawJsonClan: '',
    // rawJsonMembers: '',
    // rawJsonCapital: ''
  },

  onShow() {
    this.detectClan();
  },

  detectClan() {
    this.setData({ loading: true, error: null });

    // 优先级: selectedClanTag > settings.defaultClanTag > defaultPlayer.clanTag > bindings
    const selectedTag = wx.getStorageSync(SELECTED_CLAN_TAG);
    if (selectedTag) {
      this.setData({ clanTag: selectedTag });
      this.loadClanData(selectedTag);
      return;
    }

    // 从 settings 读取
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        let clanTag = '';
        if (res.result && res.result.ok) {
          // 优先用 settings 的 defaultClanTag（暂不支持，用 player 的 clanTag）
          const defaultTag = res.result.defaultPlayerTag;
          const player = (res.result.players || []).find(p => p.playerTag === defaultTag) || (res.result.players || [])[0];
          if (player && player.clanTag) {
            clanTag = player.clanTag;
          }
        }

        if (!clanTag) {
          // 尝试从 clanService 读取绑定的部落
          this.loadFromClanService();
          return;
        }

        wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
        this.setData({ clanTag });
        this.loadClanData(clanTag);
      },
      fail: () => {
        this.loadFromClanService();
      }
    });
  },

  loadFromClanService() {
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.clans && res.result.clans.length > 0) {
          const clanTag = res.result.clans[0].clanTag;
          wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
          this.setData({ clanTag });
          this.loadClanData(clanTag);
        } else {
          this.setData({ loading: false, hasClan: false });
        }
      },
      fail: () => {
        this.setData({ loading: false, hasClan: false, error: '网络请求失败' });
      }
    });
  },

  loadClanData(clanTag, options = {}) {
    const { forceRefresh = false } = options;
    if (!clanTag) {
      this.setData({ loading: false, hasClan: false });
      return;
    }

    let loadedCount = 0;
    const totalRequests = 3;

    const checkDone = () => {
      loadedCount++;
      if (loadedCount >= totalRequests) {
        this.setData({ loading: false });
      }
    };

    // 1. getClan（带缓存）
    const clanCacheKey = cache.makeClanFullKey(clanTag);
    if (!forceRefresh) {
      const clanCached = cache.getCache(clanCacheKey);
      if (clanCached.hit && !clanCached.expired) {
        const clan = normalizeClanData(clanCached.data);
        // const jsonPreview = JSON.stringify(clan, null, 2);
        this.setData({
          hasClan: true,
          clan,
          clanBadgeUrl: getClanBadgeUrl(clan),
          clanUpdatedAt: cache.formatCacheTime(clanCached.savedAt),
          clanCacheAge: cache.formatAge(clanCached.ageMs),
          clanDataSource: 'cache'
          // rawJsonClan: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
        });
        checkDone();
      } else {
        this._fetchClan(clanTag, clanCacheKey, checkDone);
      }
    } else {
      this._fetchClan(clanTag, clanCacheKey, checkDone);
    }

    // 2. getMembers（带缓存）
    const membersCacheKey = cache.makeClanMembersKey(clanTag);
    if (!forceRefresh) {
      const membersCached = cache.getCache(membersCacheKey);
      if (membersCached.hit && !membersCached.expired) {
        const members = membersCached.data;
        // const jsonPreview = JSON.stringify(members, null, 2);
        this.setData({
          members,
          membersUpdatedAt: cache.formatCacheTime(membersCached.savedAt),
          membersCacheAge: cache.formatAge(membersCached.ageMs),
          membersDataSource: 'cache'
          // rawJsonMembers: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
        });
        checkDone();
      } else {
        this._fetchMembers(clanTag, membersCacheKey, checkDone);
      }
    } else {
      this._fetchMembers(clanTag, membersCacheKey, checkDone);
    }

    // 3. getCapitalRaidSeasons（带缓存）
    const capitalCacheKey = cache.makeCapitalRaidKey(clanTag);
    if (!forceRefresh) {
      const capitalCached = cache.getCache(capitalCacheKey);
      if (capitalCached.hit && !capitalCached.expired) {
        const raids = capitalCached.data;
        // const jsonPreview = JSON.stringify(raids, null, 2);
        this.setData({
          capitalRaids: raids,
          capitalUpdatedAt: cache.formatCacheTime(capitalCached.savedAt),
          capitalCacheAge: cache.formatAge(capitalCached.ageMs),
          capitalDataSource: 'cache'
          // rawJsonCapital: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
        });
        checkDone();
      } else {
        this._fetchCapitalRaids(clanTag, capitalCacheKey, checkDone);
      }
    } else {
      this._fetchCapitalRaids(clanTag, capitalCacheKey, checkDone);
    }
  },

  _fetchClan(clanTag, cacheKey, callback) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: clanTag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const rawClan = res.result.data;
          const clan = normalizeClanData(rawClan);
          // const jsonPreview = JSON.stringify(rawClan, null, 2);
          cache.setCache(cacheKey, rawClan);
          this.setData({
            hasClan: true,
            clan,
            clanBadgeUrl: getClanBadgeUrl(clan),
            clanUpdatedAt: cache.formatCacheTime(Date.now()),
            clanCacheAge: '刚刚',
            clanDataSource: 'network'
            // rawJsonClan: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
          });
        } else {
          this.setData({ error: (res.result && res.result.message) || '获取部落信息失败' });
        }
        callback();
      },
      fail: () => {
        this.setData({ error: '网络请求失败' });
        callback();
      }
    });
  },

  _fetchMembers(clanTag, cacheKey, callback) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getMembers', tag: clanTag, limit: 50 },
      success: (res) => {
        if (res.result && res.result.ok) {
          const members = res.result.data.items || [];
          // const jsonPreview = JSON.stringify(members, null, 2);
          cache.setCache(cacheKey, members);
          this.setData({
            members,
            membersUpdatedAt: cache.formatCacheTime(Date.now()),
            membersCacheAge: '刚刚',
            membersDataSource: 'network'
            // rawJsonMembers: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
          });
        }
        callback();
      },
      fail: () => { callback(); }
    });
  },

  _fetchCapitalRaids(clanTag, cacheKey, callback) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCapitalRaidSeasons', tag: clanTag, limit: 3 },
      success: (res) => {
        if (res.result && res.result.ok) {
          const raids = res.result.data.items || [];
          // const jsonPreview = JSON.stringify(raids, null, 2);
          cache.setCache(cacheKey, raids);
          this.setData({
            capitalRaids: raids,
            capitalUpdatedAt: cache.formatCacheTime(Date.now()),
            capitalCacheAge: '刚刚',
            capitalDataSource: 'network'
            // rawJsonCapital: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
          });
        }
        callback();
      },
      fail: () => { callback(); }
    });
  },

  // 刷新
  onRefresh() {
    if (this.data.clanTag) {
      this.loadClanData(this.data.clanTag, { forceRefresh: true });
    }
  },

  // 切换部落
  onSwitchClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  // 绑定部落
  goBindClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  // 新增部落
  onAddClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  // 成员排序
  onSortChange(e) {
    const sort = e.currentTarget.dataset.sort;
    this.setData({ memberSort: sort });
  },

  // 成员搜索
  onMemberSearch(e) {
    this.setData({ memberSearch: e.detail.value });
  },

  // 查看部落战（跳转到对战 tab）
  goWar() {
    wx.switchTab({ url: '/pages/clan/index/index' });
  },

  // 折叠
  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  // 复制 JSON（开发调试用，暂不开放）
  // onCopyJson(e) {
  //   const type = e.currentTarget.dataset.type;
  //   let data = '';
  //   if (type === 'clan') data = this.data.rawJsonClan;
  //   else if (type === 'members') data = this.data.rawJsonMembers;
  //   else if (type === 'capital') data = this.data.rawJsonCapital;
  //   if (!data) return;
  //   wx.setClipboardData({ data, success: () => { wx.showToast({ title: '已复制', icon: 'success' }); } });
  // },

  // 跳转部落详情
  goClanDetail() {
    if (this.data.clanTag) {
      wx.navigateTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(this.data.clanTag) });
    }
  }
});
