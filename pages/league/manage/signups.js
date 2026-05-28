Page({
  data: {
    eventId: '',
    event: null,
    signups: [],
    filteredSignups: [],
    loading: false,

    // 筛选模式
    filterMode: 'all', // all, matched, unassigned, noClan
    groupBy: 'none', // none, clan, match
    groupedSignups: []
  },

  onLoad(options) {
    if (options && options.id) {
      this.setData({ eventId: options.id });
      this.loadData(options.id);
    } else {
      this.loadCurrentEvent();
    }
  },

  onShow() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId);
    }
  },

  loadCurrentEvent() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getOpenMonthlyLeague' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.event) {
          const event = res.result.event;
          this.setData({ eventId: event._id, event });
          this.loadData(event._id);
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => {
        this.setData({ loading: false });
      }
    });
  },

  loadData(eventId) {
    this.setData({ loading: true });

    let loaded = 0;
    const checkDone = () => { loaded++; if (loaded >= 2) this.setData({ loading: false }); };

    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getEvent', eventId: eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ event: res.result.event });
        }
      },
      complete: checkDone
    });

    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'listEventSignups', eventId: eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const signups = (res.result.signups || []).map(s => this.normalizeSignup(s));
          this.setData({ signups });
          this.applyFilter();
        }
      },
      complete: checkDone
    });
  },

  normalizeSignup(s) {
    // 兼容新旧字段
    const heroesForWar = s.heroesForWar || [];
    const availableHeroTotalLevel = s.availableHeroTotalLevel
      || heroesForWar.filter(h => h.available !== false).reduce((sum, h) => sum + (h.level || 0), 0);

    return {
      ...s,
      availableHeroTotalLevel,
      matchStatus: s.matchStatus || 'unassigned',
      darkElixirMatchValue: s.darkElixirMatchValue !== null && s.darkElixirMatchValue !== undefined
        ? s.darkElixirMatchValue
        : (/^\d+$/.test(String(s.darkElixirMatch || '')) ? Number(s.darkElixirMatch) : null),
      preferredClanName: s.preferredClanName || '',
      currentClanName: s.currentClanName || '',
      assignedClanName: s.assignedClanName || '',
      assignedGroup: s.assignedGroup || ''
    };
  },

  // ========== 筛选 ==========

  setFilter(e) {
    this.setData({ filterMode: e.currentTarget.dataset.value });
    this.applyFilter();
  },

  setGroupBy(e) {
    this.setData({ groupBy: e.currentTarget.dataset.value });
    this.applyFilter();
  },

  applyFilter() {
    const { signups, filterMode, groupBy } = this.data;

    let filtered;
    if (filterMode === 'all') {
      filtered = signups;
    } else {
      filtered = signups.filter(s => s.matchStatus === filterMode);
    }

    // 排序：可用英雄总级降序
    filtered.sort((a, b) => (b.availableHeroTotalLevel || 0) - (a.availableHeroTotalLevel || 0));

    this.setData({ filteredSignups: filtered });

    // 分组
    if (groupBy === 'clan') {
      const groups = {};
      filtered.forEach(s => {
        const key = s.preferredClanName || '暂不确定';
        if (!groups[key]) groups[key] = { label: key, items: [] };
        groups[key].items.push(s);
      });
      this.setData({ groupedSignups: Object.values(groups) });
    } else if (groupBy === 'match') {
      const labels = { matched: '已自动匹配', unassigned: '待分配', noClan: '无部落' };
      const groups = {};
      filtered.forEach(s => {
        const key = s.matchStatus || 'unassigned';
        const label = labels[key] || key;
        if (!groups[key]) groups[key] = { label, items: [] };
        groups[key].items.push(s);
      });
      // 固定顺序
      const ordered = ['matched', 'unassigned', 'noClan'].map(k => groups[k]).filter(Boolean);
      this.setData({ groupedSignups: ordered });
    } else {
      this.setData({ groupedSignups: [] });
    }
  },

  // ========== 审核操作 ==========

  approve(e) {
    this.review(e.currentTarget.dataset.id, 'approved');
  },

  reject(e) {
    this.review(e.currentTarget.dataset.id, 'rejected');
  },

  review(signupId, adminReviewStatus) {
    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'reviewSignup',
        signupId: signupId,
        adminReviewStatus: adminReviewStatus
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const signups = this.data.signups.map(s => {
            if (s._id === signupId) return { ...s, adminReviewStatus };
            return s;
          });
          this.setData({ signups });
          this.applyFilter();
          wx.showToast({ title: adminReviewStatus === 'approved' ? '已恢复报名' : '已移出', icon: 'success' });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  assignMode(e) {
    const signupId = e.currentTarget.dataset.id;
    const mode = e.currentTarget.dataset.mode;

    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'reviewSignup',
        signupId: signupId,
        assignedMode: mode
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const signups = this.data.signups.map(s => {
            if (s._id === signupId) return { ...s, assignedMode: mode };
            return s;
          });
          this.setData({ signups });
          this.applyFilter();
          wx.showToast({ title: '已分配', icon: 'success' });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  }
});
