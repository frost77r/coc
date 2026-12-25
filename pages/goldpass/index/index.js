// pages/goldpass/index/index.js
// 金票赛季页面

var cocDomain = require('../../../utils/cache/domains/coc');
var iconService = require('../../../utils/cocIconService');

Page({
  data: {
    loading: true,
    error: '',
    goldPass: null,
    countdown: '',
    startTimeText: '',
    endTimeText: '',
    heroIconUrl: ''
  },

  _loadedOnce: false,
  countdownTimer: null,

  onLoad() {
    this.setData({ heroIconUrl: iconService.getEquipmentIcon('Royal Gem') });
    this.loadGoldPass();
  },

  onUnload() {
    this.stopCountdown();
  },

  onHide() {
    this.stopCountdown();
  },

  onShow() {
    if (this.data.goldPass) {
      this.startCountdown();
    }
  },

  loadGoldPass(options) {
    var opts = options || {};
    var self = this;
    this.setData({ loading: !this._loadedOnce, error: '' });

    cocDomain.getGoldPass({
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh
    }).then(function(res) {
      var gp = res.data;
      if (!gp) {
        self.setData({ error: '获取金票信息失败', loading: false });
        return;
      }

      self.setData({
        goldPass: gp,
        startTimeText: self.formatCocDate(gp.startTime),
        endTimeText: self.formatCocDate(gp.endTime),
        loading: false
      });
      self._loadedOnce = true;
      self.startCountdown();
    }).catch(function() {
      if (!self._loadedOnce) {
        self.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  startCountdown() {
    this.stopCountdown();
    var self = this;
    var updateCountdown = function() {
      var goldPass = self.data.goldPass;
      if (!goldPass || !goldPass.endTime) return;

      var diff = self.parseCocTime(goldPass.endTime) - Date.now();
      if (diff <= 0) {
        self.setData({ countdown: '赛季已结束' });
        self.stopCountdown();
        return;
      }

      var days = Math.floor(diff / 86400000);
      var hours = Math.floor((diff % 86400000) / 3600000);
      var minutes = Math.floor((diff % 3600000) / 60000);
      var seconds = Math.floor((diff % 60000) / 1000);
      self.setData({
        countdown: days + '天 ' + String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0')
      });
    };

    updateCountdown();
    this.countdownTimer = setInterval(updateCountdown, 1000);
  },

  stopCountdown() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  },

  parseCocTime(timeStr) {
    if (!timeStr) return 0;
    try {
      return new Date(timeStr.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/, '$1-$2-$3T$4:$5:$6')).getTime();
    } catch (e) {
      return 0;
    }
  },

  formatCocDate(timeStr) {
    if (!timeStr) return '';
    var d = this.parseCocTime(timeStr);
    if (!d) return timeStr;
    var date = new Date(d);
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0') + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
  },

  onRefresh() {
    this.loadGoldPass({ forceRefresh: true, preferCache: false });
  },

  onRetry() {
    this.loadGoldPass({ forceRefresh: true, preferCache: false });
  },

  onPullDownRefresh() {
    this.loadGoldPass({ forceRefresh: true, preferCache: false });
    wx.stopPullDownRefresh();
  }
});
