const { callApi } = require('../../utils/api');

const CATEGORY_LABELS = {
  news: '新闻',
  'release-notes': '更新日志',
  esports: '电竞',
  community: '社区',
};

Page({
  data: { news: [], loading: true, error: '', heroImageUrl: 'https://api.frost77r.cn/news/hero-bg.webp' },
  onLoad() { this.loadNews(); },
  async loadNews() {
    this.setData({ loading: true, error: '' });
    try {
      const res = await callApi('newsService', { action: 'getNews' });
      const body = res && res.result;
      if (!body || !body.ok) throw new Error((body && body.message) || '资讯加载失败');
      const news = Array.isArray(body.data) ? body.data.map((item, index) => ({
        ...item,
        displayIndex: String(index + 1).padStart(2, '0'),
        categoryLabel: CATEGORY_LABELS[item.category] || item.category || '官方资讯',
        timeText: this.formatTime(item.publishedAt),
      })) : [];
      this.setData({ news, loading: false });
    } catch (err) {
      this.setData({ loading: false, error: err.message || '网络请求失败' });
    } finally {
      wx.stopPullDownRefresh();
    }
  },
  formatTime(value) {
    const timestamp = Number(value || 0);
    if (!timestamp) return '官方发布';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '官方发布';
    const elapsed = Math.max(0, Date.now() - timestamp);
    const hour = 60 * 60 * 1000;
    if (elapsed < hour) return '刚刚';
    if (elapsed < 24 * hour) return `${Math.floor(elapsed / hour)}小时前`;
    if (elapsed < 7 * 24 * hour) return `${Math.floor(elapsed / (24 * hour))}天前`;
    const y = date.getFullYear(); const m = String(date.getMonth() + 1).padStart(2, '0'); const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },
  onPullDownRefresh() { this.loadNews(); },
  onRetry() { this.loadNews(); },
  onNewsTap(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/news/detail?id=${id}` });
  },
  onCopyUrl(event) {
    const url = event.currentTarget.dataset.url;
    if (!url) return;
    wx.setClipboardData({ data: url, success: () => wx.showToast({ title: '原文链接已复制', icon: 'success' }) });
  },
});
