const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const { translateItemName } = require('../../../utils/cocI18n');
const villageMeta = require('../data/villageMeta');
const iconService = require('../../../utils/cocIconService');
const cnStore = require('../../../utils/cnAccountStore');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const { DEFAULT_PLAYER } = require('../../../utils/storageKeys');
const { getIconByType, getTownHallIcon } = iconService;

const STORAGE_KEY = 'coc_village_export_v1';

const CAT_DEFS = [
  { key: 'bld', label: '建筑', iconType: 'townhalls', iconName: '19', badge: '建' },
  { key: 'wall', label: '城墙', iconType: 'village', iconName: 'Wall', badge: '墙' },
  { key: 'trap', label: '陷阱', iconType: 'village', iconName: 'Bomb', badge: '陷' },
  { key: 'hero', label: '英雄', iconType: 'heroes', iconName: 'Barbarian King', badge: '英' },
  { key: 'lab', label: '实验室', iconType: 'troops', iconName: 'Barbarian', badge: '研' },
  { key: 'pet', label: '战宠', iconType: 'pets', iconName: 'L.A.S.S.I', badge: '宠' }
];

const CRAFTED_DEFENSE_ICONS = {
  'Hot Candle': '/pages/toolbox/assets/crafted-hot-candle.webp',
  'Hero Hunter': '/pages/toolbox/assets/crafted-hero-hunter.webp',
  'Cake-A-Pult': '/pages/toolbox/assets/crafted-cake-a-pult.webp'
};

const HELPER_ICONS = {
  "Builder's Apprentice": '/pages/toolbox/assets/helper-apprentice.webp',
  'Lab Assistant': '/pages/toolbox/assets/helper-lab-assistant.webp',
  'Alchemist': '/pages/toolbox/assets/helper-alchemist.webp'
};

const CRAFTING_STATION_ICON = '/pages/toolbox/assets/crafted-station.webp';

function getMetaIcon(meta) {
  if (!meta) return '';
  if (meta.c === 'hero') {
    return /^(Smasher|Logger|Longshot)$/.test(meta.e)
      ? getIconByType('guardians', meta.e)
      : getIconByType('heroes', meta.e);
  }
  if (meta.c === 'pet') return getIconByType('pets', meta.e);
  if (meta.c === 'squad' || / Squad$/.test(meta.e)) return getIconByType('squads', meta.e);
  if (meta.c === 'guardian') return getIconByType('guardians', meta.e);
  if (meta.c === 'bld' || meta.c === 'wall' || meta.c === 'trap') {
    return getIconByType('village', meta.e);
  }
  if (meta.c === 'lab') {
    const name = meta.e;
    return getIconByType(/Spell$/.test(name) ? 'spells' : (/Siege|Wrecker|Blimp|Slammer|Launcher|Drill|Flinger|Wagon|Barracks/.test(name) ? 'sieges' : 'troops'), name);
  }
  return '';
}

const SAMPLE_EXPORT = {
  tag: '#DEMO19TH',
  timestamp: Math.floor(Date.now() / 1000),
  buildings: [
    { data: 1000001, lvl: 19 },
    { data: 1000010, lvl: 19, cnt: 220 },
    { data: 1000010, lvl: 20, cnt: 105 },
    { data: 1000012, lvl: 16, cnt: 3 },
    { data: 1000012, lvl: 17, cnt: 1, timer: 432000 },
    { data: 1000027, lvl: 11, cnt: 3 },
    { data: 1000021, lvl: 13, cnt: 4 },
    { data: 1000067, lvl: 6, cnt: 2 },
    { data: 1000077, lvl: 4, cnt: 1, timer: 518400 },
    { data: 1000107, lvl: 1, cnt: 2 },
    { data: 1000014, lvl: 14, cnt: 1 }
  ],
  traps: [
    { data: 12000000, lvl: 13, cnt: 8 },
    { data: 12000002, lvl: 10, cnt: 7 },
    { data: 12000006, lvl: 6, cnt: 9 }
  ],
  heroes: [
    { data: 28000000, lvl: 102 },
    { data: 28000001, lvl: 104, timer: 259200 },
    { data: 28000002, lvl: 78 },
    { data: 28000004, lvl: 52 }
  ],
  units: [
    { data: 4000000, lvl: 12 },
    { data: 4000005, lvl: 12 },
    { data: 4000008, lvl: 12, timer: 604800 },
    { data: 4000015, lvl: 11 }
  ],
  spells: [
    { data: 26000000, lvl: 13 },
    { data: 26000002, lvl: 6 },
    { data: 26000005, lvl: 7 }
  ],
  pets: [
    { data: 73000000, lvl: 12 },
    { data: 73000003, lvl: 10 },
    { data: 73000009, lvl: 10 }
  ]
};

function formatCostShort(n) {
  const v = Number(n) || 0;
  if (v <= 0) return '0';
  if (v >= 100000000) return (v / 100000000).toFixed(2) + '亿';
  if (v >= 10000) return Math.round(v / 10000) + '万';
  return String(v);
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s === 0) return '已完成';
  const totalHours = Math.ceil(s / 3600);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return days + '天' + (hours > 0 ? (hours + '时') : '');
  return Math.max(1, hours) + '小时';
}

function formatDays(sec, workers) {
  const s = Math.max(0, Number(sec) || 0);
  if (s === 0) return '0天';
  const d = s / 86400 / Math.max(1, workers || 1);
  if (d < 1) return Math.ceil(d * 24) + '时';
  return (d >= 10 ? Math.round(d) : d.toFixed(1)) + '天';
}

function parseVillageExport(rawObj, builderCount) {
  if (!rawObj || typeof rawObj !== 'object') {
    throw new Error('无效的 JSON 数据');
  }
  const sections = ['buildings', 'traps', 'heroes', 'units', 'siege_machines', 'spells', 'pets', 'guardians'];
  const hasAny = sections.some(k => Array.isArray(rawObj[k]) && rawObj[k].length > 0);
  if (!hasAny) {
    throw new Error('未识别到部落冲突村庄导出字段（buildings/heroes/units）');
  }

  // 识别大本等级
  let th = 0;
  (rawObj.buildings || []).forEach(b => {
    if (b && Number(b.data) === 1000001) {
      th = Math.max(th, Number(b.lvl || b.level || 0));
    }
  });
  if (!th) th = 19;

  const exportTs = Number(rawObj.timestamp || 0);
  const elapsedSec = exportTs > 1000000000 ? Math.max(0, Math.floor(Date.now() / 1000) - exportTs) : 0;

  const catStats = {};
  CAT_DEFS.forEach(c => {
    catStats[c.key] = {
      key: c.key,
      label: c.label,
      doneLv: 0,
      totalLv: 0,
      costGold: 0,
      costElixir: 0,
      costDark: 0,
      timeSec: 0,
      unmaxedCount: 0
    };
  });

  const activeUpgrades = [];
  const unmaxedItems = [];
  let totalDoneLv = 0;
  let totalAllLv = 0;
  let totalGold = 0;
  let totalElixir = 0;
  let totalDark = 0;
  let builderTimeSec = 0;
  let labTimeSec = 0;
  let petTimeSec = 0;

  sections.forEach(secKey => {
    const arr = Array.isArray(rawObj[secKey]) ? rawObj[secKey] : [];
    arr.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const rawId = Number(entry.data);
      // 工艺台（1000097）为限时赛季建筑，单独解析 types[].modules[]，不计入永久建筑满本百分比
      if (rawId === 1000097) return;
      // 守护者 ID 兼容国际服 1070000xx 与国服 1610000xx
      const lookupId = (secKey === 'guardians' && rawId >= 161000000 && rawId < 162000000)
        ? (107000000 + (rawId % 1000000))
        : rawId;
      const meta = villageMeta.VILLAGE_META[lookupId];
      if (!meta) return;
      const id = lookupId;
      const curLv = Number(entry.lvl != null ? entry.lvl : (entry.level || 0));
      const cnt = Math.max(1, Number(entry.cnt || 1));
      const calc = villageMeta.calcRemainingForItem(meta, curLv, th, cnt);
      if (calc.maxLv <= 0) return;

      const displayName = meta.n === meta.e ? translateItemName(meta.e) : meta.n;
      const cs = catStats[meta.c];
      if (cs) {
        cs.doneLv += calc.doneLv;
        cs.totalLv += calc.totalLv;
        cs.timeSec += calc.timeSec;
        if (meta.r === 'g') cs.costGold += calc.cost;
        else if (meta.r === 'e') cs.costElixir += calc.cost;
        else if (meta.r === 'd') cs.costDark += calc.cost;
      }

      totalDoneLv += calc.doneLv;
      totalAllLv += calc.totalLv;
      if (meta.r === 'g') totalGold += calc.cost;
      else if (meta.r === 'e') totalElixir += calc.cost;
      else if (meta.r === 'd') totalDark += calc.cost;

      if (meta.c === 'lab') labTimeSec += calc.timeSec;
      else if (meta.c === 'pet') petTimeSec += calc.timeSec;
      else if (meta.c !== 'wall') builderTimeSec += calc.timeSec;

      if (entry.timer && Number(entry.timer) > 0) {
        const remSec = Math.max(0, Number(entry.timer) - elapsedSec);
        activeUpgrades.push({
          key: secKey + '_' + id + '_' + idx,
          name: displayName,
          iconUrl: getMetaIcon(meta),
          iconBadge: meta.c === 'bld' ? '建' : (meta.c === 'wall' ? '墙' : (meta.c === 'trap' ? '陷' : (meta.c === 'hero' ? '英' : (meta.c === 'pet' ? '宠' : '研')))),
          fromLv: curLv,
          toLv: curLv + 1,
          remSec,
          remText: formatDuration(remSec),
          done: remSec === 0
        });
      }

      if (curLv < calc.maxLv) {
        if (cs) cs.unmaxedCount += cnt;
        unmaxedItems.push({
          key: secKey + '_' + id + '_' + curLv + '_' + idx,
          cat: meta.c,
          name: displayName,
          iconUrl: getMetaIcon(meta),
          iconBadge: meta.c === 'bld' ? '建' : (meta.c === 'wall' ? '墙' : (meta.c === 'trap' ? '陷' : (meta.c === 'hero' ? '英' : (meta.c === 'pet' ? '宠' : '研')))),
          count: cnt,
          curLv,
          maxLv: calc.maxLv,
          cost: calc.cost,
          costText: formatCostShort(calc.cost),
          resLabel: meta.r === 'g' ? '金币' : (meta.r === 'e' ? '圣水' : (meta.r === 'd' ? '黑油' : '')),
          resCode: meta.r,
          timeSec: calc.timeSec,
          timeText: calc.timeSec > 0 ? formatDuration(calc.timeSec) : (meta.c === 'wall' ? '仅需资源' : '即时升级')
        });
      }
    });
  });

  // 工艺台（限时精工防御）与村落助手单独解析，并绑定官方 3D 图标
  const craftedParsed = villageJsonAdapter.parseCraftedDefenses(rawObj.buildings || [], elapsedSec);
  const craftedDefenses = craftedParsed.defenses.map(d => ({
    ...d,
    iconUrl: CRAFTED_DEFENSE_ICONS[d.enName] || CRAFTING_STATION_ICON
  }));
  if (craftedParsed.activeTimers.length > 0) {
    craftedParsed.activeTimers.forEach(t => {
      activeUpgrades.push({
        ...t,
        iconUrl: CRAFTING_STATION_ICON,
        iconBadge: '工'
      });
    });
  }
  const helpers = villageJsonAdapter.parseHelpers(rawObj.helpers).map(h => ({
    ...h,
    iconUrl: HELPER_ICONS[h.enName] || ''
  }));

  activeUpgrades.sort((a, b) => a.remSec - b.remSec);
  unmaxedItems.sort((a, b) => b.timeSec - a.timeSec || b.cost - a.cost);

  const overallPct = totalAllLv > 0 ? Number(((totalDoneLv / totalAllLv) * 100).toFixed(1)) : 0;
  const categories = CAT_DEFS.map(c => {
    const s = catStats[c.key];
    const pct = s.totalLv > 0 ? Number(((s.doneLv / s.totalLv) * 100).toFixed(1)) : 100;
    const workers = (c.key === 'lab' || c.key === 'pet') ? 1 : builderCount;
    const def = CAT_DEFS.find(x => x.key === c.key) || {};
    return {
      key: c.key,
      label: c.label,
      iconUrl: def.iconType === 'townhalls' ? getTownHallIcon(def.iconName) : (def.iconType ? getIconByType(def.iconType, def.iconName) : ''),
      iconBadge: def.badge,
      pct,
      hasData: s.totalLv > 0,
      unmaxedCount: s.unmaxedCount,
      timeText: c.key === 'wall' ? (s.unmaxedCount + ' 块待升') : formatDays(s.timeSec, workers)
    };
  });

  return {
    tag: rawObj.tag || '未标明标签',
    th,
    overallPct,
    builderDaysText: formatDays(builderTimeSec, builderCount),
    labDaysText: formatDays(labTimeSec, 1),
    petDaysText: formatDays(petTimeSec, 1),
    totalGoldText: formatCostShort(totalGold),
    totalElixirText: formatCostShort(totalElixir),
    totalDarkText: formatCostShort(totalDark),
    craftedStationIcon: CRAFTING_STATION_ICON,
    craftedDefenses,
    helpers,
    activeUpgrades,
    categories,
    unmaxedItems
  };
}

Page({
  data: {
    themeStyle: '',
    townHallIcon: '',
    accountName: '',
    isLinkedCn: false,
    builderCount: 6,
    activeCat: 'all',
    report: null,
    visibleUnmaxed: [],

    showModal: false,
    jsonInput: '',
    importError: ''
  },

  onLoad() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        if (this._rawExport) this._rebuildReport();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._restoreSaved();
  },

  onUnload() {
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  _restoreSaved() {
    try {
      // 若当前默认账号为国服 JSON 账号，优先按账号自动载入其独立快照（无需重复粘贴）
      const defPlayer = wx.getStorageSync(DEFAULT_PLAYER) || null;
      const defTag = defPlayer && (defPlayer.playerTag || defPlayer.tag);
      if (defTag && cnStore.isCnAccount(defTag)) {
        const cnRaw = cnStore.getRawJson(defTag);
        if (cnRaw) {
          this._linkedCnTag = defTag;
          this._rawExport = cnRaw;
          this._rebuildReport();
          return;
        }
      }
      const saved = wx.getStorageSync(STORAGE_KEY);
      if (saved && typeof saved === 'object') {
        this._linkedCnTag = saved.tag && cnStore.isCnAccount(saved.tag) ? saved.tag : '';
        this._rawExport = saved;
        this._rebuildReport();
      }
    } catch (e) {}
  },

  _resolveAccountDisplay(tag) {
    const norm = villageJsonAdapter.normalizeTag(tag);
    if (norm === '#DEMO19TH') {
      return { name: '19 本示例村庄', isCn: false };
    }
    if (norm) {
      const cnMeta = cnStore.getAccountMeta(norm);
      if (cnMeta) {
        return { name: cnMeta.playerName || norm, isCn: true };
      }
      try {
        const defPlayer = wx.getStorageSync(DEFAULT_PLAYER) || null;
        const defTag = defPlayer && villageJsonAdapter.normalizeTag(defPlayer.playerTag || defPlayer.tag);
        if (defTag && defTag === norm) {
          return { name: defPlayer.playerName || defPlayer.name || norm, isCn: !!(defPlayer.isCn || defPlayer.region === 'cn') };
        }
      } catch (e) {}
    }
    return { name: '', isCn: false };
  },

  _rebuildReport() {
    if (!this._rawExport) {
      this.setData({ report: null, visibleUnmaxed: [], accountName: '', isLinkedCn: false });
      return;
    }
    try {
      const report = parseVillageExport(this._rawExport, this.data.builderCount);
      this._allUnmaxed = report.unmaxedItems;
      const { unmaxedItems, ...summaryReport } = report;
      if (this._linkedCnTag && report.overallPct > 0) {
        cnStore.updateProgressPct(this._linkedCnTag, report.overallPct);
      }
      const disp = this._resolveAccountDisplay(this._linkedCnTag || report.tag);
      this.setData({
        report: summaryReport,
        townHallIcon: getTownHallIcon(report.th),
        accountName: disp.name,
        isLinkedCn: disp.isCn
      }, () => this._filterUnmaxed());
    } catch (e) {
      wx.showToast({ title: e.message || '解析失败', icon: 'none' });
    }
  },

  _filterUnmaxed() {
    const all = this._allUnmaxed || [];
    const cat = this.data.activeCat;
    const filtered = cat === 'all' ? all : all.filter(it => it.cat === cat);
    this.setData({ visibleUnmaxed: filtered.slice(0, 60) });
  },

  onSelectBuilders(e) {
    const n = Number(e.currentTarget.dataset.count) || 6;
    if (n === this.data.builderCount) return;
    haptics.tap();
    this.setData({ builderCount: n }, () => this._rebuildReport());
  },

  onSelectCat(e) {
    const cat = e.currentTarget.dataset.cat;
    if (!cat) return;
    haptics.tap();
    const next = cat === this.data.activeCat ? 'all' : cat;
    this.setData({ activeCat: next }, () => this._filterUnmaxed());
  },

  onReimportTap() {
    haptics.tap();
    wx.showActionSheet({
      itemList: ['从剪贴板读取并校验', '手动粘贴 JSON'],
      success: (sheet) => {
        if (sheet.tapIndex === 1) {
          this.onOpenModal();
          return;
        }
        this.onQuickPaste();
      }
    });
  },

  onQuickPaste() {
    wx.getClipboardData({
      success: (res) => {
        const text = String((res && res.data) || '').trim();
        if (!text) {
          wx.showToast({ title: '剪贴板为空，请先复制导出 JSON', icon: 'none' });
          return;
        }
        this._confirmAndApplyJsonText(text);
      },
      fail: () => {
        wx.showToast({ title: '读取剪贴板失败', icon: 'none' });
      }
    });
  },

  _confirmAndApplyJsonText(text) {
    let obj;
    let previewReport;
    try {
      obj = villageJsonAdapter.parseRawVillageJson(text);
      previewReport = parseVillageExport(obj, this.data.builderCount);
    } catch (e) {
      const msg = e.message && e.message.includes('JSON') ? 'JSON 格式有误，请完整复制游戏导出数据' : (e.message || '解析失败');
      wx.showModal({
        title: '未检测到有效 JSON',
        content: msg + '\n\n请先在游戏内「设置 → 更多设置 → 导出数据 → 复制」，或选择手动粘贴。',
        confirmText: '手动粘贴',
        success: (r) => {
          if (r.confirm) this.onOpenModal();
        }
      });
      return;
    }

    const currentTag = this.data.report && this.data.report.tag ? villageJsonAdapter.normalizeTag(this.data.report.tag) : '';
    const nextTag = obj.tag ? villageJsonAdapter.normalizeTag(obj.tag) : '';
    const nextDisp = this._resolveAccountDisplay(nextTag);
    const nextLabel = nextDisp.name && nextDisp.name !== nextTag ? `${nextDisp.name} (${nextTag})` : (nextTag || '未标明标签');
    const isDiffAccount = !!(currentTag && currentTag !== '#DEMO19TH' && nextTag && nextTag !== currentTag);

    const title = isDiffAccount ? '剪贴板账号不一致' : '确认导入该村庄进度？';
    const content = isDiffAccount
      ? `当前显示：${this.data.accountName || currentTag} (${currentTag})\n剪贴板中：${nextLabel}（TH${previewReport.th} · ${previewReport.overallPct}%）\n\n确认要切换展示剪贴板中的账号进度吗？`
      : `账号：${nextLabel}\n大本：TH${previewReport.th}  全村进度：${previewReport.overallPct}%\n正在升级：${previewReport.activeUpgrades.length} 项`;

    wx.showModal({
      title,
      content,
      confirmText: isDiffAccount ? '确认切换' : '确认导入',
      success: (r) => {
        if (r.confirm) this._applyJsonText(text);
      }
    });
  },

  onOpenModal() {
    this.setData({ showModal: true, jsonInput: '', importError: '' });
  },

  onCloseModal() {
    this.setData({ showModal: false });
  },

  noop() {},

  onJsonInput(e) {
    this.setData({ jsonInput: e.detail.value, importError: '' });
  },

  onSubmitJson() {
    const text = String(this.data.jsonInput || '').trim();
    if (!text) {
      this.setData({ importError: '请粘贴游戏内导出的 JSON 内容' });
      return;
    }
    if (this._applyJsonText(text)) {
      this.setData({ showModal: false });
    }
  },

  _applyJsonText(text) {
    try {
      const obj = villageJsonAdapter.parseRawVillageJson(text);
      const report = parseVillageExport(obj, this.data.builderCount);
      this._rawExport = obj;
      try { wx.setStorageSync(STORAGE_KEY, obj); } catch (e) {}
      // 若标签对应已有国服账号，自动同步更新该国服账号快照与完成度
      if (obj.tag && cnStore.isCnAccount(obj.tag)) {
        this._linkedCnTag = obj.tag;
        cnStore.upsertFromJson(obj, { playerTag: obj.tag });
        if (report && report.overallPct > 0) {
          cnStore.updateProgressPct(obj.tag, report.overallPct);
        }
      }
      this.setData({ activeCat: 'all', importError: '' }, () => this._rebuildReport());
      wx.showToast({ title: '全村进度已更新', icon: 'success' });
      return true;
    } catch (e) {
      const msg = e.message && e.message.includes('JSON') ? 'JSON 格式有误，请完整复制游戏导出数据' : (e.message || '解析失败');
      this.setData({ importError: msg });
      wx.showToast({ title: msg, icon: 'none' });
      return false;
    }
  },

  onLoadSample() {
    this._rawExport = SAMPLE_EXPORT;
    this.setData({ activeCat: 'all' }, () => this._rebuildReport());
    wx.showToast({ title: '已载入 19 本示例数据', icon: 'none' });
  },

  onClearSaved() {
    wx.showModal({
      title: '清除进度数据',
      content: '确认清除本地保存的村庄导出数据吗？',
      success: (res) => {
        if (!res.confirm) return;
        this._rawExport = null;
        this._allUnmaxed = [];
        try { wx.removeStorageSync(STORAGE_KEY); } catch (e) {}
        this.setData({ report: null, visibleUnmaxed: [] });
      }
    });
  }
});
