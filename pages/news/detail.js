'use strict';

const { callApi } = require('../../utils/api');
const themeManager = require('../../utils/themeManager');
const haptics = require('../../utils/haptics');

const CATEGORY_LABELS = {
  news: '官方新闻',
  'release-notes': '更新日志',
  esports: '电竞赛事',
  community: '社区活动'
};

function parseInlineSegments(text) {
  const src = String(text || '').replace(/`([^`]+)`/g, '$1').trim();
  if (!src) return [];
  const segments = [];
  const re = /\*\*([^*]+)\*\*/g;
  let lastIdx = 0;
  let match;
  while ((match = re.exec(src)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: src.slice(lastIdx, match.index), bold: false });
    }
    if (match[1]) {
      segments.push({ text: match[1], bold: true });
    }
    lastIdx = re.lastIndex;
  }
  if (lastIdx < src.length) {
    segments.push({ text: src.slice(lastIdx), bold: false });
  }
  return segments.length ? segments : [{ text: src, bold: false }];
}

function parseMarkdownToSections(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  const lines = text.split('\n');
  const sections = [];
  let current = null;

  const ensureSection = (title) => {
    if (!current) {
      current = { title: title || '', blocks: [] };
      sections.push(current);
    }
    return current;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || /^[-*_]{3,}$/.test(line)) continue;

    // 跳过重复主标题（顶部 Hero 已有标题），若后续出现则作为普通小节标题
    if (/^#\s+/.test(line)) {
      if (sections.length === 0) continue;
      current = { title: line.replace(/^#\s+/, '').replace(/\*\*/g, '').trim(), blocks: [] };
      sections.push(current);
      continue;
    }

    if (/^##\s+/.test(line)) {
      current = { title: line.replace(/^##\s+/, '').replace(/\*\*/g, '').trim(), blocks: [] };
      sections.push(current);
      continue;
    }

    if (/^###+\s+/.test(line)) {
      const sec = ensureSection('详细内容');
      sec.blocks.push({
        type: 'h3',
        text: line.replace(/^###+\s+/, '').replace(/\*\*/g, '').trim()
      });
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      const sec = ensureSection('重点解读');
      sec.blocks.push({
        type: 'bullet',
        segments: parseInlineSegments(bulletMatch[1])
      });
      continue;
    }

    const numMatch = line.match(/^(\d+)[.、)]\s+(.*)$/);
    if (numMatch) {
      const sec = ensureSection('重点解读');
      sec.blocks.push({
        type: 'numbered',
        num: numMatch[1],
        segments: parseInlineSegments(numMatch[2])
      });
      continue;
    }

    const sec = ensureSection('正文解读');
    sec.blocks.push({
      type: 'paragraph',
      segments: parseInlineSegments(line)
    });
  }

  return sections
    .filter(s => s.blocks.length > 0)
    .map((s, idx) => ({
      indexText: String(idx + 1).padStart(2, '0'),
      title: s.title,
      blocks: s.blocks
    }));
}

Page({
  data: {
    themeStyle: '',
    loading: true,
    error: '',
    detail: null,
    categoryLabel: '官方资讯',
    timeText: '',
    coverUrl: '',
    summaryText: '',
    sections: []
  },

  onLoad(options) {
    this.newsId = options && options.id ? Number(options.id) : 0;
    this.setData({
      themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default')
    });
    this.loadDetail();
  },

  async loadDetail() {
    if (!this.newsId || !Number.isFinite(this.newsId)) {
      this.setData({ loading: false, error: '资讯编号无效' });
      return;
    }
    this.setData({ loading: true, error: '' });
    try {
      const res = await callApi('newsService', { action: 'getNewsDetail', id: this.newsId });
      const body = res && res.result;
      if (!body || !body.ok || !body.data) {
        throw new Error((body && body.message) || '资讯详情加载失败');
      }
      const d = body.data;
      const categoryLabel = CATEGORY_LABELS[d.category] || d.category || '官方资讯';
      const coverUrl = d.aiImageUrl || d.imageUrl || 'https://api.frost77r.cn/news/hero-bg.webp';
      const sections = parseMarkdownToSections(d.aiDetail || '');
      const summaryText = String(d.aiSummary || '').replace(/\*\*/g, '').trim();

      if (d.title) {
        wx.setNavigationBarTitle({ title: categoryLabel });
      }

      this.setData({
        detail: d,
        categoryLabel,
        timeText: this.formatTime(d.publishedAt),
        coverUrl,
        summaryText,
        sections,
        loading: false,
        error: ''
      });
    } catch (err) {
      this.setData({ loading: false, error: (err && err.message) || '网络请求失败' });
    }
  },

  formatTime(value) {
    const ts = Number(value || 0);
    if (!ts) return 'Supercell 官方公告';
    const date = new Date(ts);
    if (Number.isNaN(date.getTime()) || date.getFullYear() < 2015) return 'Supercell 官方公告';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  onRetry() {
    haptics.tap();
    this.loadDetail();
  },

  onPreviewCover() {
    const url = this.data.coverUrl;
    if (!url) return;
    wx.previewImage({ current: url, urls: [url] });
  },

  onCopyUrl() {
    haptics.tap();
    const url = this.data.detail && this.data.detail.url;
    if (!url) {
      wx.showToast({ title: '暂无原文链接', icon: 'none' });
      return;
    }
    wx.setClipboardData({
      data: url,
      success: () => wx.showToast({ title: '原文链接已复制', icon: 'success' })
    });
  },

  onShareAppMessage() {
    const d = this.data.detail || {};
    return {
      title: d.title || '部落冲突官方资讯解读',
      path: `/pages/news/detail?id=${this.newsId || ''}`,
      imageUrl: this.data.coverUrl || undefined
    };
  }
});
