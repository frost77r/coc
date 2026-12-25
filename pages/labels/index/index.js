// pages/labels/index/index.js
// 标签查询页面 - 部落标签 / 玩家标签

var cocDomain = require('../../../utils/cache/domains/coc');
var { translateLabelName } = require('../../../utils/cocI18n');

Page({
  data: {
    loading: true,
    error: '',
    refreshError: '',
    activeTab: 'clan', // clan | player
    clanLabels: [],
    playerLabels: []
  },

  _loadedOnce: false,
  _requestId: 0,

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
    var requestId = ++this._requestId;
    var hasLoaded = this._loadedOnce;
    this.setData({
      loading: !hasLoaded,
      error: '',
      refreshError: ''
    });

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
      if (requestId !== self._requestId) return;
      var clanRes = results[0];
      var playerRes = results[1];
      var clanData = clanRes.data || {};
      var playerData = playerRes.data || {};

      var mapLabel = function(it) {
        if (!it) return it;
        return Object.assign({}, it, {
          nameCn: translateLabelName(it.name)
        });
      };
      self.setData({
        clanLabels: (clanData.items || clanData || []).map(mapLabel),
        playerLabels: (playerData.items || playerData || []).map(mapLabel),
        loading: false,
        error: '',
        refreshError: ''
      });
      self._loadedOnce = true;
    }).catch(function() {
      if (requestId !== self._requestId) return;
      if (self._loadedOnce) {
        self.setData({ loading: false, refreshError: '刷新标签失败，请下拉重试' });
      } else {
        self.setData({ error: '获取标签失败', loading: false });
      }
    }).then(function() {
      if (requestId === self._requestId) wx.stopPullDownRefresh();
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
