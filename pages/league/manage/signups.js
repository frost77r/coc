Page({
  data: {
    eventId: '',
    event: null,
    signups: [],
    filteredSignups: [],
    loading: false,
    filterStatus: 'all'
  },

  onLoad(options) {
    if (options && options.id) {
      this.setData({ eventId: options.id });
      this.loadData(options.id);
    } else {
      this.loadCurrentEvent();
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

    // 并行加载赛事信息和报名列表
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
          const signups = res.result.signups || [];
          this.setData({ signups });
          this.applyFilter();
        }
      },
      complete: checkDone
    });
  },

  // ========== 筛选 ==========

  setFilter(e) {
    this.setData({ filterStatus: e.currentTarget.dataset.value });
    this.applyFilter();
  },

  applyFilter() {
    const { signups, filterStatus } = this.data;
    let filtered;

    if (filterStatus === 'all') {
      filtered = signups;
    } else {
      filtered = signups.filter(s => (s.adminReviewStatus || 'pending') === filterStatus);
    }

    // 按大本等级降序，英雄总级降序
    filtered.sort((a, b) => {
      if ((b.townHallLevel || 0) !== (a.townHallLevel || 0)) {
        return (b.townHallLevel || 0) - (a.townHallLevel || 0);
      }
      return (b.heroTotalLevel || 0) - (a.heroTotalLevel || 0);
    });

    this.setData({ filteredSignups: filtered });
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
          // 乐观更新本地数据
          const signups = this.data.signups.map(s => {
            if (s._id === signupId) {
              return { ...s, adminReviewStatus: adminReviewStatus };
            }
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
            if (s._id === signupId) {
              return { ...s, assignedMode: mode };
            }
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
