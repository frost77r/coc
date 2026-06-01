// utils
const { formatRole, getClanBadgeUrl, formatCocTime } = require('../../../utils/cocFormat');
const { DEFAULT_CLAN, SELECTED_CLAN_TAG } = require('../../../utils/storageKeys');
const cache = require('../../../utils/cache');
const {
  formatClanType, formatWarFrequency, formatBoolean, formatApiReason,
  translateWarLeagueName, translateLeagueName, translateLeagueTierName,
  translateCapitalLeagueName, formatCapitalRaidState
} = require('../../../utils/cocI18n');

// 成员头像：优先 leagueTier，其次 league
function getMemberAvatarIcon(member) {
  if (member.leagueTier && member.leagueTier.iconUrls) {
    return member.leagueTier.iconUrls.large || member.leagueTier.iconUrls.small || '';
  }
  if (member.league && member.league.iconUrls) {
    return member.league.iconUrls.medium || member.league.iconUrls.small || member.league.iconUrls.tiny || '';
  }
  return '';
}

// 标准化部落数据
function normalizeClanData(clan) {
  if (!clan) return null;
  return {
    ...clan,
    warFrequencyText: formatWarFrequency(clan.warFrequency),
    typeText: formatClanType(clan.type),
    warLeagueNameText: translateWarLeagueName(clan.warLeague && clan.warLeague.name),
    capitalLeagueNameText: translateCapitalLeagueName(clan.capitalLeague && clan.capitalLeague.name)
  };
}

// 标准化成员列表
function normalizeMembers(members) {
  if (!Array.isArray(members)) return [];
  return members.map(m => ({
    ...m,
    avatarIconUrl: getMemberAvatarIcon(m),
    roleText: formatRole(m.role),
    leagueNameText: translateLeagueName(m.league && m.league.name),
    leagueTierNameText: translateLeagueTierName(m.leagueTier && m.leagueTier.name)
  }));
}


function onCopyJson(e) {
  const type = e.currentTarget.dataset.type;
  const app = getApp();
  let data = null;
  switch (type) {
    case 'clan':
      data = app.globalData.clanData;
      break;
    case 'members':
      data = app.globalData.clanMembers;
      break;
    case 'capital':
      data = app.globalData.capitalData;
      break;
  }
  if (!data) {
    wx.showToast({ title: '暂无数据', icon: 'none' });
    return;
  }
  wx.setClipboardData({
    data: JSON.stringify(data, null, 2),
    success() {
      wx.showToast({ title: '已复制到剪贴板', icon: 'success' });
    },
    fail() {
      wx.showToast({ title: '复制失败', icon: 'none' });
    }
  });
}

Page({
  data: {
    loading: true,
    error: null,
    hasClan: false,
    loadedOnce: false,
    clanTag: '',

    // 部落数据
    clan: null,
    clanBadgeUrl: '',

    // 成员
    members: [],
    filteredMembers: [],
    memberSort: 'trophies',
    memberSearch: '',

    // 都城突袭
    capitalRaids: [],

    // 折叠
    collapseLabels: true,
    collapseCapital: true,
    collapseMembers: true
  },

  onShow() {
    const app = getApp();
    if (app.globalData.needReloadClan) {
      app.globalData.needReloadClan = false;
      this.setData({ loadedOnce: false });
      this.detectClan();
      return;
    }
    if (this.data.loadedOnce && this.data.hasClan && this.data.clanTag) {
      return;
    }
    this.detectClan();
  },

  detectClan() {
    this.setData({ loading: true, error: null });

    const selectedTag = wx.getStorageSync(SELECTED_CLAN_TAG);
    if (selectedTag) {
      this.setData({ clanTag: selectedTag });
      this.loadClanData(selectedTag);
      return;
    }

    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        let clanTag = '';
        if (res.result && res.result.ok) {
          const defaultTag = res.result.defaultPlayerTag;
          const player = (res.result.players || []).find(p => p.playerTag === defaultTag) || (res.result.players || [])[0];
          if (player && player.clanTag) {
            clanTag = player.clanTag;
          }
        }
        if (!clanTag) {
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
          const clanTag = res.result.defaultClanTag || res.result.clans[0].clanTag;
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
        this.setData({ loading: false, loadedOnce: true });
      }
    };

    // 1. getClan
    const clanCacheKey = cache.makeClanFullKey(clanTag);
    if (!forceRefresh) {
      const clanCached = cache.getCache(clanCacheKey);
      if (clanCached.hit && !clanCached.expired) {
        const clan = normalizeClanData(clanCached.data);
        this.setData({
          hasClan: true, clan,
          clanBadgeUrl: getClanBadgeUrl(clan)
        });
        checkDone();
      } else {
        this._fetchClan(clanTag, clanCacheKey, checkDone);
      }
    } else {
      this._fetchClan(clanTag, clanCacheKey, checkDone);
    }

    // 2. getMembers
    const membersCacheKey = cache.makeClanMembersKey(clanTag);
    if (!forceRefresh) {
      const membersCached = cache.getCache(membersCacheKey);
      if (membersCached.hit && !membersCached.expired) {
        this.setData({ members: normalizeMembers(membersCached.data) });
        this._updateFilteredMembers();
        checkDone();
      } else {
        this._fetchMembers(clanTag, membersCacheKey, checkDone);
      }
    } else {
      this._fetchMembers(clanTag, membersCacheKey, checkDone);
    }

    // 3. getCapitalRaidSeasons
    const capitalCacheKey = cache.makeCapitalRaidKey(clanTag);
    if (!forceRefresh) {
      const capitalCached = cache.getCache(capitalCacheKey);
      if (capitalCached.hit && !capitalCached.expired) {
        this.setData({ capitalRaids: this._normalizeRaids(capitalCached.data) });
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
          cache.setCache(cacheKey, rawClan);
          this.setData({
            hasClan: true, clan,
            clanBadgeUrl: getClanBadgeUrl(clan)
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
          cache.setCache(cacheKey, members);
          this.setData({ members: normalizeMembers(members) });
          this._updateFilteredMembers();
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
          cache.setCache(cacheKey, raids);
          this.setData({ capitalRaids: this._normalizeRaids(raids) });
        }
        callback();
      },
      fail: () => { callback(); }
    });
  },

  // 下拉刷新
  onPullDownRefresh() {
    if (this.data.clanTag) {
      this.loadClanData(this.data.clanTag, { forceRefresh: true });
    }
    setTimeout(() => wx.stopPullDownRefresh(), 1000);
  },

  // 刷新
  onRefresh() {
    if (this.data.clanTag) {
      this.loadClanData(this.data.clanTag, { forceRefresh: true });
      wx.showToast({ title: '已刷新', icon: 'success' });
    }
  },

  // 切换部落
  onSwitchClan() {
    const currentTag = this.data.clanTag;
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: '获取部落列表失败', icon: 'none' });
          return;
        }
        const clans = res.result.clans || [];

        if (!clans.length) {
          wx.showToast({ title: '暂无部落', icon: 'none' });
          return;
        }

        // 显示操作菜单：切换 + 删除
        wx.showActionSheet({
          itemList: ['切换部落', '删除部落'],
          success: (menuRes) => {
            if (menuRes.tapIndex === 0) {
              // 切换部落
              this._showSwitchClanSheet(clans, currentTag);
            } else if (menuRes.tapIndex === 1) {
              // 删除部落
              this._showDeleteClanSheet(clans);
            }
          }
        });
      },
      fail: () => {
        wx.showToast({ title: '获取部落列表失败', icon: 'none' });
      }
    });
  },

  // 显示切换部落列表
  _showSwitchClanSheet(clans, currentTag) {
    const candidates = clans.filter(c => c.clanTag !== currentTag);
    if (!candidates.length) {
      wx.showToast({ title: '当前暂无可切换部落', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: candidates.map(c => {
        const name = c.clanName || '未命名部落';
        const tag = c.clanTag || '';
        const level = c.clanLevel ? ' · Lv' + c.clanLevel : '';
        const typeText = c.type === 'manage' ? '管理' : '关注';
        return `[${typeText}] ${name} ${tag}${level}`;
      }),
      success: (sheetRes) => {
        const selected = candidates[sheetRes.tapIndex];
        this._setDefaultClan(selected);
      }
    });
  },

  // 显示删除部落列表
  _showDeleteClanSheet(clans) {
    wx.showActionSheet({
      itemList: clans.map(c => {
        const name = c.clanName || '未命名部落';
        const tag = c.clanTag || '';
        const typeText = c.type === 'manage' ? '解除管理' : '取消关注';
        return `${typeText}: ${name} ${tag}`;
      }),
      success: (res) => {
        const selected = clans[res.tapIndex];
        this._confirmDeleteClan(selected);
      }
    });
  },

  // 确认删除部落
  _confirmDeleteClan(clan) {
    const name = clan.clanName || clan.clanTag || '未知部落';
    const typeText = clan.type === 'manage' ? '解除管理' : '取消关注';
    wx.showModal({
      title: typeText,
      content: `确定移除 ${name} 吗？`,
      confirmText: '删除',
      confirmColor: '#EF4444',
      success: (res) => {
        if (res.confirm) {
          this._doDeleteClan(clan.clanTag);
        }
      }
    });
  },

  // 执行删除部落
  _doDeleteClan(clanTag) {
    wx.showLoading({ title: '删除中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'removeClan', clanTag },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '删除成功', icon: 'success' });
          // 重新加载数据
          this.setData({ loadedOnce: false });
          this.detectClan();
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '删除失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  _setDefaultClan(clan) {
    const clanTag = clan.clanTag || clan.tag;
    wx.showLoading({ title: '切换中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'setDefaultClan', clanTag },
      success: (res) => {
        wx.hideLoading();
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        const app = getApp();
        app.globalData.needReloadWar = true;
        wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
        wx.setStorageSync(DEFAULT_CLAN, { clanTag: clan.clanTag, clanName: clan.clanName });
        this.setData({
          clanTag,
          clan: null,
          members: [],
          capitalRaids: [],
          loadedOnce: false,
          loading: true,
          error: null
        });
        this.loadClanData(clanTag);
        wx.showToast({ title: '已切换部落', icon: 'success' });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      }
    });
  },

  // 新增部落
  onAddClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  // 成员排序
  onSortChange(e) {
    const sort = e.currentTarget.dataset.sort;
    this.setData({ memberSort: sort });
    this._updateFilteredMembers();
  },

  // 成员搜索
  onMemberSearch(e) {
    this.setData({ memberSearch: e.detail.value });
    this._updateFilteredMembers();
  },

  // 计算过滤+排序后的成员列表
  _updateFilteredMembers() {
    const { members, memberSearch, memberSort } = this.data;
    let list = members;

    if (memberSearch) {
      const q = memberSearch.toLowerCase();
      list = list.filter(m =>
        (m.name && m.name.toLowerCase().indexOf(q) >= 0) ||
        (m.tag && m.tag.toLowerCase().indexOf(q) >= 0)
      );
    }

    if (memberSort === 'trophies') {
      list = [...list].sort((a, b) => (b.trophies || 0) - (a.trophies || 0));
    } else if (memberSort === 'donations') {
      list = [...list].sort((a, b) => (b.donations || 0) - (a.donations || 0));
    } else if (memberSort === 'role') {
      const roleOrder = { leader: 0, coLeader: 1, admin: 2, member: 3 };
      list = [...list].sort((a, b) => (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9));
    }

    this.setData({ filteredMembers: list });
  },

  // 标准化都城突袭数据
  _normalizeRaids(raids) {
    if (!Array.isArray(raids)) return [];
    return raids.map(r => ({
      ...r,
      stateText: formatCapitalRaidState(r.state)
    }));
  },

  // 折叠
  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  }
});
