// pages/labels/index/index.js
// 标签查询页面 - 部落标签 / 玩家标签

var cocDomain = require('../../../utils/cache/domains/coc');

Page({
  data: {
    loading: true,
    error: '',
    activeTab: 'clan', // clan | player
    clanLabels: [],
    playerLabels: []
  },

  _loadedOnce: false,

  onLoad() {
    this.loadLabels();
  },

  switchTab(e) {
    var key = e.currentTarget.dataset.key;
    this.setData({ activeTab: key });
  },

  loadLabels(options) {
    var opts = options || {};
    var self = this;
    this.setData({ loading: !this._loadedOnce, error: '' });

    var clanOpts = {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh
    };
    var playerOpts = {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh
    };

    Promise.all([
      cocDomain.getLabels('clan', clanOpts),
      cocDomain.getLabels('player', playerOpts)
    ]).then(function(results) {
      var clanRes = results[0];
      var playerRes = results[1];
      var clanData = clanRes.data || {};
      var playerData = playerRes.data || {};

      self.setData({
        clanLabels: clanData.items || clanData || [],
        playerLabels: playerData.items || playerData || [],
        loading: false
      });
      self._loadedOnce = true;
    }).catch(function() {
      if (!self._loadedOnce) {
        self.setData({ error: '获取标签失败', loading: false });
      }
    });
  },

  onRefresh() {
    this.loadLabels({ forceRefresh: true, preferCache: false });
  },

  onRetry() {
    this.loadLabels({ forceRefresh: true, preferCache: false });
  },

  onPullDownRefresh() {
    this.loadLabels({ forceRefresh: true, preferCache: false });
    wx.stopPullDownRefresh();
  }
});
