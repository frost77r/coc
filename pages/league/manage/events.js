var leagueDomain = require('../../../utils/cache/domains/league');
var cache = require('../../../utils/cache');

Page({
  data: {
    events: [],
    loading: false
  },

  _loadedOnce: false,

  onShow() {
    var dirty = cache.peek(cache.keys.leagueEvents(null));
    this.loadEvents({
      preferCache: !dirty,
      forceRefresh: !!dirty,
      backgroundRefresh: !dirty
    });
  },

  onPullDownRefresh() {
    this.loadEvents({ forceRefresh: true, preferCache: false });
  },

  loadEvents: function(options) {
    var self = this;
    var opts = options || {};

    if (!this._loadedOnce) {
      this.setData({ loading: true });
    }

    leagueDomain.getEvents(null, {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      backgroundRefresh: !!opts.backgroundRefresh
    })
      .then(function(res) {
        self.setData({ events: res.data || [], loading: false });
        self._loadedOnce = true;
      })
      .catch(function() {
        if (!self._loadedOnce) {
          wx.showToast({ title: '加载失败', icon: 'none' });
          self.setData({ loading: false });
        }
      })
      .then(function() {
        wx.stopPullDownRefresh();
      });
  },

  goCreateEvent: function() {
    wx.navigateTo({ url: '/pages/league/manage/create' });
  },

  goDetail: function(e) {
    var id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/league/manage/detail?id=' + id });
  },

  getStatusLabel: function(status) {
    var map = { open: '报名中', closed: '已关闭', archived: '已归档' };
    return map[status] || status;
  }
});
