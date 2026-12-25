'use strict';

const { callApi } = require('../../../utils/api');
const { parseArmyShareCode, initArmyIdMap, onArmyMapUpdated } = require('../../../utils/cocArmy');
const iconService = require('../../../utils/cocIconService');
const toolboxSync = require('../../../utils/toolboxSync');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');

const CACHE_KEY = 'coc_meta_armies_cache_v1';
const CACHE_TTL_MS = 20 * 60 * 1000;

// 本地参考基准（当后端尚未完成首次采样或离线时兜底，确保页面永不空白）
const LOCAL_BASELINE = {
  source: 'baseline',
  sampleDate: '2026-12-25',
  playersSampled: 0,
  totalBattles: 0,
  rankings: [
    {
      rank: 1,
      id: 'root_rider',
      name: '根蔓流',
      tags: ['地面推进', '容错高'],
      iconType: 'troops',
      iconName: 'Root Rider',
      count: 0,
      usageRate: 28.4,
      threeStarRate: 64.2,
      avgDestruction: 91.8,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_12u6x110-8x12-5x7-4x123-2x28-2x58-1x82-2x5-1x135s3x2-2x5-1x9-1x70-2x120i2x53-1x12d1x2',
          threeStarRate: 66.5,
          avgDestruction: 92.6
        }
      ]
    },
    {
      rank: 2,
      id: 'dragons',
      name: '飞龙 / 双龙流',
      tags: ['空中主力', '稳健三星'],
      iconType: 'troops',
      iconName: 'Dragon',
      count: 0,
      usageRate: 23.6,
      threeStarRate: 61.5,
      avgDestruction: 90.4,
      topArmies: [
        {
          shareCode: 'h1p3e17_20-2p16e4_24-4p10e40_13-6p4e43_35u11x8-10x5-2x23-1x52s3x16-2x2-2x5-1x9-1x120i10x5d1x2',
          threeStarRate: 63.1,
          avgDestruction: 91.2
        }
      ]
    },
    {
      rank: 3,
      id: 'fireball',
      name: '大火球体系',
      tags: ['精准爆破', '高上限'],
      iconType: 'equipment',
      iconName: 'Fireball',
      count: 0,
      usageRate: 17.8,
      threeStarRate: 68.4,
      avgDestruction: 92.9,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p11e22_24-4p10e40_12u3x66-5x7-4x28-2x58-3x5-4x1-1x91s2x10-4x35-2x2-1x9-1x53i2x53-1x12d1x2',
          threeStarRate: 70.2,
          avgDestruction: 93.4
        }
      ]
    },
    {
      rank: 4,
      id: 'meteor_smash',
      name: '流星巨人 / 投掷流',
      tags: ['高本重装', '平推阵型'],
      iconType: 'troops',
      iconName: 'Meteor Golem',
      count: 0,
      usageRate: 11.5,
      threeStarRate: 59.8,
      avgDestruction: 89.6,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_13u4x177-6x132-4x7-2x28-2x58-1x135s3x2-2x5-1x9-1x70-1x120i2x53-1x12d1x2',
          threeStarRate: 61.0,
          avgDestruction: 90.1
        }
      ]
    },
    {
      rank: 5,
      id: 'super_blimp',
      name: '飞艇超弓 / 超法',
      tags: ['飞艇爆本', '强拆核心'],
      iconType: 'troops',
      iconName: 'Super Archer',
      count: 0,
      usageRate: 9.4,
      threeStarRate: 58.6,
      avgDestruction: 88.9,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_20-2p16e4_34-4p10e40_12u9x8-8x5-1x17-2x23-1x52s2x16-6x35-1x2i4x27-2x4-4x2d1x35',
          threeStarRate: 59.7,
          avgDestruction: 89.5
        }
      ]
    },
    {
      rank: 6,
      id: 'yeti_smash',
      name: '雪怪 / 雷霆泰坦流',
      tags: ['中路强推', '抗伤出色'],
      iconType: 'troops',
      iconName: 'Super Yeti',
      count: 0,
      usageRate: 5.8,
      threeStarRate: 56.9,
      avgDestruction: 88.1,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_12u5x147-4x7-4x12-3x28-2x58-1x87s3x2-2x5-1x3-1x9-1x120i2x53-1x12d1x2',
          threeStarRate: 57.8,
          avgDestruction: 88.7
        }
      ]
    },
    {
      rank: 7,
      id: 'edrag',
      name: '雷龙一字划',
      tags: ['链式电击', '上手简单'],
      iconType: 'troops',
      iconName: 'Electro Dragon',
      count: 0,
      usageRate: 3.5,
      threeStarRate: 46.2,
      avgDestruction: 83.4,
      topArmies: [
        {
          shareCode: 'h1p3e17_20-2p16e4_24-4p10e40_13-6p4e43_35u8x59-14x5-1x62s4x2-5x5i10x5d1x2',
          threeStarRate: 48.0,
          avgDestruction: 84.5
        }
      ]
    }
  ]
};

function buildCopyLink(shareCode) {
  if (!shareCode) return '';
  if (/^https?:\/\//i.test(shareCode)) return shareCode;
  return 'https://link.clashofclans.com/cn?action=CopyArmy&army=' + shareCode;
}

Page({
  data: {
    themeStyle: '',
    loading: true,
    sortBy: 'usage', // 'usage' | 'threeStar'
    source: 'baseline',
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

  async _loadData(forceRefresh) {
    // 1. 优先读 20 分钟本地缓存快速首屏
    if (!forceRefresh) {
      try {
        const cached = wx.getStorageSync(CACHE_KEY);
        if (cached && cached.data && (Date.now() - Number(cached.ts || 0)) < CACHE_TTL_MS) {
          this._rawData = cached.data;
          this._renderData(cached.data);
          return;
        }
      } catch (e) {}
    }

    this.setData({ loading: !this._rawData });
    try {
      const res = await callApi('metaArmyService', { action: 'getHotArmies', forceRefresh: !!forceRefresh });
      const r = res && res.result;
      if (r && r.ok && r.data && Array.isArray(r.data.rankings) && r.data.rankings.length > 0) {
        this._rawData = r.data;
        try { wx.setStorageSync(CACHE_KEY, { ts: Date.now(), data: r.data }); } catch (e) {}
        this._renderData(r.data);
        return;
      }
    } catch (e) {}

    // 后端尚未同步新接口或离线时优雅回退本地基准
    this._rawData = LOCAL_BASELINE;
    this._renderData(LOCAL_BASELINE);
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
      source: raw.source || 'baseline',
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
      note: '来自热门流派榜',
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
