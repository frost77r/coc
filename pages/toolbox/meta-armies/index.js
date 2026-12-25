'use strict';

const { callApi } = require('../../../utils/api');
const { parseArmyShareCode, initArmyIdMap, onArmyMapUpdated } = require('../../../utils/cocArmy');
const iconService = require('../../../utils/cocIconService');
const toolboxSync = require('../../../utils/toolboxSync');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');

const CACHE_KEY = 'coc_meta_armies_live_v1';
const CACHE_TTL_MS = 20 * 60 * 1000;

function buildCopyLink(shareCode) {
  if (!shareCode) return '';
  if (/^https?:\/\//i.test(shareCode)) return shareCode;
  return 'https://link.clashofclans.com/cn?action=CopyArmy&army=' + shareCode;
}

Page({
  data: {
    themeStyle: '',
    loading: true,
    error: '',
    sortBy: 'usage', // 'usage' | 'threeStar'
    sampleDate: '',
    totalBattles: 0,
    playersSampled: 0,
    expandedId: '',
    rankings: []
  },

  onLoad() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        if (this._rawData) this._renderData(this._rawData);
      });
    }
    this._offArmyMap = onArmyMapUpdated(() => {
      if (this._rawData) this._renderData(this._rawData);
    });
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    initArmyIdMap({ backgroundRefresh: true }).catch(() => {});
    this._loadData(false);
  },

  onShow() {
    if (this._rawData) {
      this._refreshSavedFlags();
    }
  },

  onUnload() {
    if (this._offManifest) { this._offManifest(); this._offManifest = null; }
    if (this._offArmyMap) { this._offArmyMap(); this._offArmyMap = null; }
  },

  onPullDownRefresh() {
    this._loadData(true).finally(() => wx.stopPullDownRefresh());
  },

  onRetry() {
    haptics.tap();
    this._loadData(true);
  },

  async _loadData(forceRefresh) {
    if (!forceRefresh) {
      try {
        const cached = wx.getStorageSync(CACHE_KEY);
        if (cached && cached.data && cached.data.source === 'live' && Array.isArray(cached.data.rankings) && cached.data.rankings.length > 0 && (Date.now() - Number(cached.ts || 0)) < CACHE_TTL_MS) {
          this._rawData = cached.data;
          this._renderData(cached.data);
          return;
        }
      } catch (e) {}
    }

    this.setData({ loading: !this._rawData, error: '' });
    try {
      const res = await callApi('metaArmyService', { action: 'getHotArmies', forceRefresh: !!forceRefresh });
      const r = res && res.result;
      if (r && r.ok && r.data && r.data.source === 'live' && Array.isArray(r.data.rankings) && r.data.rankings.length > 0) {
        this._rawData = r.data;
        try { wx.setStorageSync(CACHE_KEY, { ts: Date.now(), data: r.data }); } catch (e) {}
        this._renderData(r.data);
        return;
      }
      this._rawData = null;
      this.setData({
        loading: false,
        rankings: [],
        totalBattles: 0,
        playersSampled: 0,
        sampleDate: '',
        error: '实时流派榜正在采集中，请稍后下拉刷新'
      });
    } catch (e) {
      this._rawData = null;
      this.setData({
        loading: false,
        rankings: [],
        error: '加载实时流派榜失败，请确认网络或后端服务已更新后重试'
      });
    }
  },

  _getSavedCodeSet() {
    const saved = toolboxSync.readLocalArmies();
    const set = new Set();
    saved.forEach(a => {
      if (a && a.code) set.add(String(a.code).trim());
    });
    return set;
  },

  _refreshSavedFlags() {
    const savedSet = this._getSavedCodeSet();
    const list = (this.data.rankings || []).map(item => ({
      ...item,
      armies: (item.armies || []).map(a => ({
        ...a,
        saved: savedSet.has(a.shareCode)
      }))
    }));
    this.setData({ rankings: list });
  },

  _renderData(raw) {
    const sortBy = this.data.sortBy || 'usage';
    const savedSet = this._getSavedCodeSet();
    const sourceList = Array.isArray(raw.rankings) ? raw.rankings.slice() : [];

    sourceList.sort((a, b) => {
      if (sortBy === 'threeStar') {
        return (Number(b.threeStarRate || 0) - Number(a.threeStarRate || 0))
          || (Number(b.usageRate || 0) - Number(a.usageRate || 0));
      }
      return (Number(b.usageRate || 0) - Number(a.usageRate || 0))
        || (Number(b.threeStarRate || 0) - Number(a.threeStarRate || 0));
    });

    const maxUsage = sourceList.reduce((m, x) => Math.max(m, Number(x.usageRate || 0)), 1);

    const rankings = sourceList.map((item, idx) => {
      const iconUrl = iconService.getIconByType(item.iconType || 'troops', item.iconName || '')
        || iconService.getIconByType('troops', item.iconName || '')
        || '';
      const barPct = Math.min(100, Math.max(8, Math.round((Number(item.usageRate || 0) / maxUsage) * 100)));
      const armies = (item.topArmies || []).slice(0, 3).map((a, aIdx) => {
        const parsed = parseArmyShareCode(a.shareCode);
        return {
          idx: aIdx + 1,
          shareCode: a.shareCode,
          threeStarRate: Number(a.threeStarRate || item.threeStarRate || 0).toFixed(1),
          avgDestruction: Number(a.avgDestruction || item.avgDestruction || 0).toFixed(1),
          heroes: (parsed.heroes || []).slice(0, 5),
          troops: (parsed.troops || []).slice(0, 14),
          spells: (parsed.spells || []).slice(0, 10),
          ccTroops: (parsed.clanCastleTroops || []).slice(0, 6),
          ccSpells: (parsed.clanCastleSpells || []).slice(0, 4),
          saved: savedSet.has(a.shareCode)
        };
      });

      return {
        rank: idx + 1,
        id: item.id,
        name: item.name,
        tags: Array.isArray(item.tags) ? item.tags.slice(0, 2) : [],
        iconUrl,
        usageRateText: Number(item.usageRate || 0).toFixed(1) + '%',
        threeStarRateText: Number(item.threeStarRate || 0).toFixed(1) + '%',
        avgDestructionText: Number(item.avgDestruction || 0).toFixed(1) + '%',
        barPct,
        armies
      };
    });

    const nextExpanded = this.data.expandedId && rankings.some(r => r.id === this.data.expandedId)
      ? this.data.expandedId
      : (rankings[0] ? rankings[0].id : '');

    this.setData({
      loading: false,
      error: '',
      sampleDate: raw.sampleDate || '',
      totalBattles: Number(raw.totalBattles || 0),
      playersSampled: Number(raw.playersSampled || 0),
      expandedId: nextExpanded,
      rankings
    });
  },

  onSelectSort(e) {
    const sortBy = e.currentTarget.dataset.sort;
    if (!sortBy || sortBy === this.data.sortBy) return;
    haptics.tap();
    this.setData({ sortBy }, () => {
      if (this._rawData) this._renderData(this._rawData);
    });
  },

  onToggleExpand(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    haptics.tap();
    this.setData({ expandedId: this.data.expandedId === id ? '' : id });
  },

  onCopyArmy(e) {
    const code = e.currentTarget.dataset.code;
    if (!code) return;
    haptics.success();
    wx.setClipboardData({
      data: buildCopyLink(code),
      success: () => wx.showToast({ title: '已复制配兵导入链接', icon: 'success' })
    });
  },

  onSaveArmy(e) {
    const code = e.currentTarget.dataset.code;
    const archName = e.currentTarget.dataset.name || '热门配兵';
    const variantIdx = Number(e.currentTarget.dataset.idx || 1);
    if (!code) return;
    haptics.tap();

    const list = toolboxSync.readLocalArmies();
    if (list.some(a => a && String(a.code || '').trim() === String(code).trim())) {
      wx.showToast({ title: '已在配兵收藏库中', icon: 'none' });
      return;
    }

    const newItem = {
      id: 'meta_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: archName + ' #' + variantIdx,
      category: '传奇杯热门',
      code: String(code).trim(),
      link: buildCopyLink(code),
      note: '来自传奇杯实时流派榜',
      createdAt: Date.now()
    };
    const nextList = [newItem].concat(list).slice(0, 60);
    toolboxSync.writeLocalArmies(nextList);
    toolboxSync.pushSaveArmy(newItem);
    this._refreshSavedFlags();
    haptics.success();
    wx.showToast({ title: '已收藏到配兵库', icon: 'success' });
  },

  onGoArmyBook() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/toolbox/army-book/index' });
  }
});
