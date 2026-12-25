'use strict';

const { callApi } = require('../../../utils/api');
const { parseArmyShareCode, initArmyIdMap, onArmyMapUpdated } = require('../../../utils/cocArmy');
const iconService = require('../../../utils/cocIconService');
const toolboxSync = require('../../../utils/toolboxSync');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');

const CACHE_KEY = 'coc_meta_armies_live_v2';
const CACHE_TTL_MS = 20 * 60 * 1000;

// 兼容后端重采样前的旧快照覆盖：名称、标签与核心兵种图标三者严格对齐
const DISPLAY_NAME_OVERRIDES = {
  balloon_squad: { name: '气球小队流', tags: ['暴力空军', '陷阱减伤'], iconType: 'squads', iconName: 'Balloon Squad' },
  pekka_titan_squad: { name: '皮卡泰坦流', tags: ['地面平推', '集火爆发'], iconType: 'squads', iconName: 'P.E.K.K.A Titan Squad' },
  dragons_squad: { name: '飞龙小队流', tags: ['空军平推', '护盾开场'], iconType: 'squads', iconName: 'Dragons Squad' },
  golem_witch_squad: { name: '石巫小队流', tags: ['召唤推进', '稳健平推'], iconType: 'squads', iconName: 'Golem Witch Squad' },
  root_rider: { name: '根蔓骑士流', tags: ['地面平推', '容错率高'], iconType: 'troops', iconName: 'Root Rider' },
  fireball_rl: { name: '火球火箭球', tags: ['火球前戏', '精准拆阵'], iconType: 'troops', iconName: 'Rocket Balloon' },
  fireball: { name: '天咏火球流', tags: ['火球前戏', '操作上限高'], iconType: 'equipment', iconName: 'Fireball' },
  super_blimp: { name: '飞艇超弓超法', tags: ['飞艇爆本', '强拆核心'], iconType: 'troops', iconName: 'Super Archer' },
  dragons: { name: '飞龙流', tags: ['空军主力', '稳健三星'], iconType: 'troops', iconName: 'Dragon' },
  super_bowler: { name: '超蓝流', tags: ['远距穿透', '地面强推'], iconType: 'troops', iconName: 'Super Bowler' },
  thrower: { name: '巨矛投手流', tags: ['超远输出', '高本主力'], iconType: 'troops', iconName: 'Thrower' },
  meteor_golem: { name: '陨石戈仑流', tags: ['高本重装', '强力抗伤'], iconType: 'troops', iconName: 'Meteor Golem' },
  meteor_smash: { name: '巨矛投手流', tags: ['超远输出', '高本主力'], iconType: 'troops', iconName: 'Thrower' },
  witch_smash: { name: '超巫流', tags: ['召唤推进', '持续施压'], iconType: 'troops', iconName: 'Super Witch' },
  yeti_smash: { name: '雪怪泰坦流', tags: ['中路强推', '抗伤出色'], iconType: 'troops', iconName: 'Super Yeti' },
  edrag: { name: '雷龙流', tags: ['链式电击', '上手简单'], iconType: 'troops', iconName: 'Electro Dragon' },
  lalo: { name: '狗球流', tags: ['高操空军', '节奏紧凑'], iconType: 'troops', iconName: 'Lava Hound' },
  hybrid_hog: { name: '矿猪流', tags: ['机动穿插', '快速收尾'], iconType: 'troops', iconName: 'Hog Rider' },
  squad_mix: { name: '混编小队流', tags: ['多小队配合', '灵活多变'], iconType: 'squads', iconName: 'Dragons Squad' },
  other: { name: '其他流派', tags: ['个性配兵', '奇袭打法'], iconType: 'troops', iconName: 'Valkyrie' }
};

const FILLER_UNITS = new Set(['Barbarian', 'Archer', 'Goblin', 'Wall Breaker', 'Minion', 'Super Wall Breaker', 'Sneaky Goblin', 'Headhunter', 'Barch Squad', 'Wall Breaker Squad', 'Minion Squad']);

function pickCoreTroopIcon(armies) {
  const top = armies && armies[0];
  if (!top || !Array.isArray(top.troops) || top.troops.length === 0) return '';
  const candidates = top.troops.filter(u => u && u.iconUrl && !FILLER_UNITS.has(u.name));
  if (candidates.length === 0) return '';
  candidates.sort((a, b) => (Number(b.count || 0) - Number(a.count || 0)));
  return candidates[0].iconUrl || '';
}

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
      const payload = r && r.data && r.data.payload ? r.data.payload : (r && r.data);
      if (r && r.ok && payload && payload.source === 'live' && Array.isArray(payload.rankings) && payload.rankings.length > 0) {
        this._rawData = payload;
        try { wx.setStorageSync(CACHE_KEY, { ts: Date.now(), data: payload }); } catch (e) {}
        this._renderData(payload);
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
      const override = DISPLAY_NAME_OVERRIDES[item.id];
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

      const resolvedType = (override && override.iconType) || item.iconType || 'troops';
      const resolvedName = (override && override.iconName) || item.iconName || '';
      const useDynamicCore = item.id === 'other' || item.id === 'squad_mix';
      const iconUrl = (useDynamicCore ? pickCoreTroopIcon(armies) : '')
        || iconService.getIconByType(resolvedType, resolvedName)
        || iconService.getIconByType('troops', resolvedName)
        || '';

      return {
        rank: idx + 1,
        id: item.id,
        name: (override && override.name) || item.name,
        tags: (override && override.tags) || (Array.isArray(item.tags) ? item.tags.slice(0, 2) : []),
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
