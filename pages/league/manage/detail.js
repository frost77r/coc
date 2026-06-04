Page({
  data: {
    event: null,
    eventId: '',
    signupStats: { total: 0, pending: 0, approved: 0, rejected: 0 },
    loading: false,
    rankBattleOverview: {},
    rankBattleTab: 'legend',
    rankBattleLoading: false
  },

  onLoad(options) {
    if (options && options.id) {
      this.setData({ eventId: options.id });
      this.loadEvent(options.id);
    }
  },

  onShow() {
    // 从报名审核页返回时刷新统计
    if (this.data.eventId) {
      this.loadSignups();
    }
  },

  loadEvent(eventId) {
    this.setData({ loading: true });

    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getEvent', eventId: eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ event: res.result.event });
          this.loadSignups();
        } else {
          wx.showToast({ title: '加载失败', icon: 'none' });
          this.setData({ loading: false });
        }
      },
      fail: () => {
        wx.showToast({ title: '网络请求失败', icon: 'none' });
        this.setData({ loading: false });
      }
    });
  },

  loadSignups() {
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'listEventSignups', eventId: this.data.eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const signups = res.result.signups || [];
          const stats = { total: signups.length, pending: 0, approved: 0, rejected: 0 };
          signups.forEach(s => {
            const st = s.adminReviewStatus || 'pending';
            if (stats[st] !== undefined) stats[st]++;
          });
          this.setData({ signupStats: stats });
        }
      },
      complete: () => {
        this.setData({ loading: false });
        this.loadRankBattleOverview(false);
      }
    });
  },

  loadRankBattleOverview(forceRefresh = false) {
    if (this.data.rankBattleLoading) return;
    this.setData({ rankBattleLoading: true });
    
    if (forceRefresh) {
      wx.showLoading({ title: '刷新战况...' });
    }

    wx.cloud.callFunction({
      name: "leagueBattleService",
      data: {
        action: "getLeagueRankBattleOverview",
        eventId: this.data.eventId,
        forceRefresh
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ rankBattleOverview: res.result });
          if (forceRefresh) wx.showToast({ title: '刷新成功', icon: 'success' });
        } else {
          if (forceRefresh) wx.showToast({ title: '刷新失败', icon: 'none' });
        }
      },
      fail: () => {
        if (forceRefresh) wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: () => {
        this.setData({ rankBattleLoading: false });
        if (forceRefresh) wx.hideLoading();
      }
    });
  },

  switchRankBattleTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ rankBattleTab: tab });
  },

  refreshRankBattle() {
    this.loadRankBattleOverview(true);
  },

  closeEvent() {
    this.setEventStatus('closeEvent', '关闭报名后成员将无法继续报名，确定关闭？');
  },

  openEvent() {
    this.setEventStatus('openEvent');
  },

  archiveEvent() {
    this.setEventStatus('archiveEvent', '归档后赛事将不可再修改，确定归档？');
  },

  setEventStatus(action, confirmMsg) {
    const doAction = () => {
      wx.cloud.callFunction({
        name: 'leagueService',
        data: { action: action, eventId: this.data.eventId },
        success: (res) => {
          if (res.result && res.result.ok) {
            wx.showToast({ title: '操作成功', icon: 'success' });
            this.loadEvent(this.data.eventId);
          } else {
            wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
          }
        },
        fail: () => {
          wx.showToast({ title: '网络请求失败', icon: 'none' });
        }
      });
    };

    if (confirmMsg) {
      wx.showModal({
        title: '确认操作',
        content: confirmMsg,
        success: (res) => {
          if (res.confirm) doAction();
        }
      });
    } else {
      doAction();
    }
  },

  goSignups() {
    wx.navigateTo({ url: '/pages/league/manage/signups?id=' + this.data.eventId });
  },

  goEdit() {
    wx.navigateTo({ url: '/pages/league/manage/create?id=' + this.data.eventId });
  }
});
