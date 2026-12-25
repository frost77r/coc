const { callApi } = require('../../utils/api');

Page({
  data: { news: [], loading: true, error: '' },
  onLoad() { this.loadNews(); },
  async loadNews() {
    this.setData({ loading: true, error: '' });
    try {
      const res = await callApi('newsService', { action: 'getNews' });
      const body = res && res.result;
      if (!body || !body.ok) throw new Error((body && body.message) || '资讯加载失败');
      this.setData({ news: Array.isArray(body.data) ? body.data.map(item => ({ ...item, timeText: this.formatTime(item.publishedAt) })) : [], loading: false });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '网络请求失败' });
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  formatTime(value) {
    const date = new Date(Number(value || 0));
    if (!Number(value) || Number.isNaN(date.getTime())) return '时间未提供';
    const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },
  onPullDownRefresh() { this.loadNews(); },
  onRetry() { this.loadNews(); },
  onNewsTap(event) {
    const url = event.currentTarget.dataset.url;
    if (!url) return;
    wx.setClipboardData({ data: url, success: () => wx.showToast({ title: '原文链接已复制', icon: 'success' }) });
  }
});
