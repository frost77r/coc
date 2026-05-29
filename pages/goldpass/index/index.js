// pages/goldpass/index/index.js
// 金票赛季页面

Page({
  data: {
    loading: true,
    error: '',
    goldPass: null,
    countdown: '',
    countdownTimer: null,
    startTimeText: '',
    endTimeText: ''
  },

  onLoad() {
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

  loadGoldPass() {
    this.setData({ loading: true, error: '' });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getGoldPassSeason' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          this.setData({ error: result.message || '获取金票信息失败', loading: false });
          return;
        }

        const gp = result.data;
        this.setData({
          goldPass: gp,
          startTimeText: this.formatCocDate(gp.startTime),
          endTimeText: this.formatCocDate(gp.endTime),
          loading: false
        });
        this.startCountdown();
      },
      fail: () => {
        this.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  startCountdown() {
    this.stopCountdown();
    const timer = setInterval(() => {
      const { goldPass } = this.data;
      if (!goldPass || !goldPass.endTime) return;

      const end = this.parseCocTime(goldPass.endTime);
      const now = Date.now();
      const diff = end - now;

      if (diff <= 0) {
        this.setData({ countdown: '赛季已结束' });
        this.stopCountdown();
        return;
      }

      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);

      this.setData({
        countdown: `${days}天 ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      });
    }, 1000);

    this.data.countdownTimer = timer;
  },

  stopCountdown() {
    if (this.data.countdownTimer) {
      clearInterval(this.data.countdownTimer);
      this.setData({ countdownTimer: null });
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
    const d = this.parseCocTime(timeStr);
    if (!d) return timeStr;
    const date = new Date(d);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  },

  onRefresh() {
    this.loadGoldPass();
  },

  onRetry() {
    this.loadGoldPass();
  }
});
