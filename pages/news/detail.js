const { callApi } = require('../../../utils/api');

Page({
  data: { loading: true, error: '', detail: null, timeText: '' },
  onLoad(options) { this.newsId = options && options.id; this.loadDetail(); },
  async loadDetail() {
    if (!this.newsId) { this.setData({ loading: false, error: '资讯编号无效' }); return; }
    try {
      const res = await callApi('newsService', { action: 'getNewsDetail', id: Number(this.newsId) });
      const body = res && res.result;
      if (!body || !body.ok || !body.data) throw new Error((body && body.message) || '资讯详情加载失败');
      this.setData({ detail: body.data, categoryLabel: ({ news: '新闻', 'release-notes': '更新日志', esports: '电竞', community: '社区' })[body.data.category] || body.data.category || '官方资讯', timeText: this.formatTime(body.data.publishedAt), loading: false });
    } catch (err) { this.setData({ loading: false, error: err.message || '网络请求失败' }); }
  },
  formatTime(value) {
    const date = new Date(Number(value || 0));
    if (Number.isNaN(date.getTime())) return '时间未提供';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },
  onRetry() { this.setData({ loading: true, error: '' }); this.loadDetail(); },
  onCopyUrl() {
    const url = this.data.detail && this.data.detail.url;
    if (url) wx.setClipboardData({ data: url, success: () => wx.showToast({ title: '原文链接已复制', icon: 'success' }) });
  },
});
