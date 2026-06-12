var leagueDomain = require('../../../utils/cache/domains/league');

Page({
  data: {
    event: null, eventId: '',
    signupStats: { total: 0, pending: 0, approved: 0, rejected: 0 },
    loading: false,
    rankBattleOverview: {}, rankBattleTab: 'legend', rankBattleLoading: false
  },

  _loadedOnce: false,

  onLoad(options) {
    if (options && options.id) {
      this.setData({ eventId: options.id });
      this.loadEvent(options.id);
    }
  },

  onShow() {
    if (this.data.eventId) {
      this.loadSignups({ preferCache: true, backgroundRefresh: true });
    }
  },

  onPullDownRefresh() {
    if (this.data.eventId) {
      this.loadEvent(this.data.eventId);
      this.loadSignups({ forceRefresh: true, preferCache: false });
    }
    setTimeout(function() { wx.stopPullDownRefresh(); }, 1000);
  },

  loadEvent: function(eventId) {
    var self = this;
    this.setData({ loading: true });

    leagueDomain.getEvent(eventId, { preferCache: true, backgroundRefresh: true })
      .then(function(res) {
        self.setData({ event: res.data });
      })
      .catch(function() {
        wx.showToast({ title: '加载失败', icon: 'none' });
        self.setData({ loading: false });
      });
  },

  loadSignups: function(options) {
    var self = this;
    var opts = options || {};

    leagueDomain.getSignups(this.data.eventId, {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      backgroundRefresh: !!opts.backgroundRefresh
    })
      .then(function(res) {
        var signups = res.data || [];
        var stats = { total: signups.length, pending: 0, approved: 0, rejected: 0 };
        signups.forEach(function(s) {
          var st = s.adminReviewStatus || 'pending';
          if (stats[st] !== undefined) stats[st]++;
        });
        self.setData({ signupStats: stats, loading: false });
        self._loadedOnce = true;
      })
      .catch(function() {
        if (!self._loadedOnce) self.setData({ loading: false });
      })
      .then(function() {
        self.loadRankBattleOverview(false);
      });
  },

  loadRankBattleOverview: function(forceRefresh) {
    var self = this;
    if (this.data.rankBattleLoading) return;
    this.setData({ rankBattleLoading: true });

    if (forceRefresh) wx.showLoading({ title: '刷新战况...' });

    wx.cloud.callFunction({
      name: 'leagueBattleService',
      data: { action: 'getLeagueRankBattleOverview', eventId: this.data.eventId, forceRefresh: forceRefresh },
      success: function(res) {
        if (res.result && res.result.ok) {
          self.setData({ rankBattleOverview: res.result });
          if (forceRefresh) wx.showToast({ title: '刷新成功', icon: 'success' });
        } else {
          if (forceRefresh) wx.showToast({ title: '刷新失败', icon: 'none' });
        }
      },
      fail: function() {
        if (forceRefresh) wx.showToast({ title: '网络请求失败', icon: 'none' });
      },
      complete: function() {
        self.setData({ rankBattleLoading: false });
        if (forceRefresh) wx.hideLoading();
      }
    });
  },

  switchRankBattleTab: function(e) {
    this.setData({ rankBattleTab: e.currentTarget.dataset.tab });
  },

  refreshRankBattle: function() {
    this.loadRankBattleOverview(true);
  },

  closeEvent: function() { this.setEventStatus('closeEvent', '关闭报名后成员将无法继续报名，确定关闭？'); },
  openEvent: function() { this.setEventStatus('openEvent'); },
  archiveEvent: function() { this.setEventStatus('archiveEvent', '归档后赛事将不可再修改，确定归档？'); },

  setEventStatus: function(action, confirmMsg) {
    var self = this;
    var doAction = function() {
      wx.cloud.callFunction({
        name: 'leagueService',
        data: { action: action, eventId: self.data.eventId },
        success: function(res) {
          if (res.result && res.result.ok) {
            wx.showToast({ title: '操作成功', icon: 'success' });
            // 失效联赛缓存
            leagueDomain.invalidateLeagueChanged(null, self.data.eventId);
            self.loadEvent(self.data.eventId);
          } else {
            wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
          }
        },
        fail: function() { wx.showToast({ title: '网络请求失败', icon: 'none' }); }
      });
    };

    if (confirmMsg) {
      wx.showModal({ title: '确认操作', content: confirmMsg, success: function(res) { if (res.confirm) doAction(); } });
    } else {
      doAction();
    }
  },

  goSignups: function() { wx.navigateTo({ url: '/pages/league/manage/signups?id=' + this.data.eventId }); },
  goEdit: function() { wx.navigateTo({ url: '/pages/league/manage/create?id=' + this.data.eventId }); }
});
