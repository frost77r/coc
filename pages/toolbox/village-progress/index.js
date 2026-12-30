const haptics = require('../../../utils/haptics');
const iconService = require('../../../utils/cocIconService');
const cnStore = require('../../../utils/cnAccountStore');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const upgradeAlertService = require('../../../utils/upgradeAlertService');
const upgradeBoostEngine = require('../../../utils/upgradeBoostEngine');
const progressEngine = require('../data/progressEngine');
const { DEFAULT_PLAYER, VILLAGE_EXPORT_PREFIX, VILLAGE_SUMMARY_PREFIX } = require('../../../utils/storageKeys');

const { getTownHallIcon } = iconService;
const { parseVillageExport, detectSlotCapacities, formatLiveCountdown, calcUpgradeTimePct } = progressEngine;

const LEGACY_STORAGE_KEY = 'coc_village_export_v1';
const BOOST_PREFS_KEY = 'coc_progress_boost_prefs_v1';

function getExportStorageKey(tag) {
  const norm = villageJsonAdapter.normalizeTag(tag);
  if (!norm) return '';
  return VILLAGE_EXPORT_PREFIX + norm.replace(/^#/, '');
}

function getSummaryStorageKey(tag) {
  const norm = villageJsonAdapter.normalizeTag(tag);
  if (!norm) return '';
  return VILLAGE_SUMMARY_PREFIX + norm.replace(/^#/, '');
}

function loadBoostPrefs() {
  try {
    const saved = wx.getStorageSync(BOOST_PREFS_KEY);
    if (saved && typeof saved === 'object') {
      const gp = [0, 10, 15, 20].includes(Number(saved.goldPassDiscount)) ? Number(saved.goldPassDiscount) : 0;
      const uh = saved.useHelpers !== false;
      return { goldPassDiscount: gp, useHelpers: uh };
    }
  } catch (e) {}
  return { goldPassDiscount: 0, useHelpers: true };
}

function saveBoostPrefs(goldPassDiscount, useHelpers) {
  try {
    wx.setStorageSync(BOOST_PREFS_KEY, { goldPassDiscount, useHelpers });
  } catch (e) {}
}

const SAMPLE_EXPORT = {
  tag: '#DEMO19TH',
  timestamp: Math.floor(Date.now() / 1000),
  helpers: [
    { data: 93000000, lvl: 8 },
    { data: 93000001, lvl: 10 },
    { data: 93000002, lvl: 5 }
  ],
  buildings: [
    { data: 1000001, lvl: 19 },
    { data: 1000015, lvl: 8, cnt: 5 },
    { data: 1000064, lvl: 1, cnt: 1 },
    { data: 1000007, lvl: 17, cnt: 1 },
    { data: 1000068, lvl: 12, cnt: 1 },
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
  ],
  buildings2: [
    { data: 1000034, lvl: 10, cnt: 1 },
    { data: 1000033, lvl: 8, cnt: 180 },
    { data: 1000041, lvl: 9, cnt: 3 },
    { data: 1000057, lvl: 10, cnt: 1 },
    { data: 1000058, lvl: 9, cnt: 1 }
  ],
  units2: [
    { data: 4000036, lvl: 20 },
    { data: 4000042, lvl: 18 }
  ],
  heroes2: [
    { data: 28000003, lvl: 35 },
    { data: 28000005, lvl: 30 }
  ]
};

Page({
  data: {
    themeStyle: '',
    townHallIcon: '',
    collectionIcon: '',
    activeAccount: null,
    accountName: '',
    isLinkedCn: false,
    isViewingOtherAccount: false,
    builderCount: 6,
    goldPassDiscount: 0,
    useHelpers: true,
    magicTab: 'bld',
    visibleMagicRecs: [],
    collapseMagic: false,
    collapseBuilderBase: true,
    activeUpgradeTab: 'all',
    visibleUpgradeSlots: [],
    crossFinishedCount: 0,
    activeCat: 'all',
    report: null,
    visibleUnmaxed: [],
    totalUnmaxedGroups: 0,
    totalUnmaxedUnits: 0,

    showModal: false,
    jsonInput: '',
    importError: ''
  },

  onLoad() {
    this._isPageVisible = true;
    const prefs = loadBoostPrefs();
    this.setData({
      collectionIcon: iconService.getEquipmentIcon('Magic Mirror') || '',
      goldPassDiscount: prefs.goldPassDiscount,
      useHelpers: prefs.useHelpers
    });
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        this.setData({ collectionIcon: iconService.getEquipmentIcon('Magic Mirror') || '' });
        if (this._rawExport) this._rebuildReport();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._restoreSaved();
  },

  onShow() {
    this._isPageVisible = true;
    this._refreshCrossFinishedCount();
    const ctx = this._getActiveAccountContext();
    const key = ctx ? (ctx.region + ':' + ctx.tag) : 'none';
    if (this._loadedAccountKey !== key) {
      this._restoreSaved();
    } else if (this._allUpgradeSlots && this._allUpgradeSlots.length) {
      this._tickCountdowns();
    }
  },

  onHide() {
    this._isPageVisible = false;
    this._stopCountdownTicker();
  },

  onUnload() {
    this._isPageVisible = false;
    this._stopCountdownTicker();
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  _stopCountdownTicker() {
    if (this._countdownTimer) {
      clearTimeout(this._countdownTimer);
      this._countdownTimer = null;
    }
  },

  _startCountdownTicker() {
    this._stopCountdownTicker();
    if (this._isPageVisible === false) return;
    const busyList = (this._allUpgradeSlots || []).filter(s => s.status === 'busy' && s.rawTimer > 0 && s.remSec > 0);
    if (!busyList.length) return;
    const minRemSec = busyList.reduce((min, s) => Math.min(min, s.remSec), Infinity);
    const nowMs = Date.now();
    const delayMs = minRemSec < 3600
      ? (1000 - (nowMs % 1000) + 20)
      : Math.min(30000, Math.max(1000, (minRemSec - 3599) * 1000));
    this._countdownTimer = setTimeout(() => this._tickCountdowns(), delayMs);
    if (this._countdownTimer && typeof this._countdownTimer.unref === 'function') {
      this._countdownTimer.unref();
    }
  },

  _tickCountdowns() {
    this._countdownTimer = null;
    const all = this._allUpgradeSlots || [];
    if (!all.length) return;
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    let crossedZero = false;
    let stillBusy = false;
    const changedByKey = {};

    all.forEach(slot => {
      if (slot.status !== 'busy' || !slot.rawTimer) return;
      const elapsed = slot.exportTs > 1000000000 ? Math.max(0, nowSec - slot.exportTs) : 0;
      const finishAtMs = Number(slot.finishAtMs || 0);
      const remSec = finishAtMs > 1000000000000
        ? Math.max(0, Math.ceil((finishAtMs - nowMs) / 1000))
        : Math.max(0, slot.rawTimer - elapsed);
      const nextRemText = formatLiveCountdown(remSec);
      const nextTimePct = calcUpgradeTimePct(remSec, slot.effectiveTotalWallSec || slot.rawTimer, slot.stepTotalSec || 0, elapsed);
      const textChanged = slot.remText !== nextRemText;
      const pctChanged = slot.timePct !== nextTimePct;
      slot.remSec = remSec;
      slot.remText = nextRemText;
      slot.timePct = nextTimePct;
      if (textChanged || pctChanged) {
        changedByKey[slot.key] = {
          remText: nextRemText,
          timePct: nextTimePct,
          textChanged,
          pctChanged
        };
      }
      if (remSec === 0) crossedZero = true;
      else stillBusy = true;
    });

    if (crossedZero) {
      this._rebuildReport();
      return;
    }

    const visible = this.data.visibleUpgradeSlots || [];
    const patch = {};
    let hasPatch = false;
    for (let i = 0; i < visible.length; i++) {
      const item = visible[i];
      if (!item || item.status !== 'busy') continue;
      const diff = changedByKey[item.key];
      if (!diff) continue;
      if (diff.textChanged) {
        patch[`visibleUpgradeSlots[${i}].remText`] = diff.remText;
        hasPatch = true;
      }
      if (diff.pctChanged) {
        patch[`visibleUpgradeSlots[${i}].timePct`] = diff.timePct;
        hasPatch = true;
      }
    }
    if (hasPatch) this.setData(patch);
    if (stillBusy) this._startCountdownTicker();
  },

  _getActiveAccountContext() {
    try {
      const defPlayer = wx.getStorageSync(DEFAULT_PLAYER) || null;
      const defTag = defPlayer && villageJsonAdapter.normalizeTag(defPlayer.playerTag || defPlayer.tag);
      if (defTag) {
        const isCn = !!(defPlayer.isCn || defPlayer.region === 'cn' || cnStore.isCnAccount(defTag));
        const cnMeta = isCn ? cnStore.getAccountMeta(defTag) : null;
        return {
          tag: defTag,
          name: (cnMeta && cnMeta.playerName) || defPlayer.playerName || defPlayer.name || defTag,
          isCn,
          region: isCn ? 'cn' : 'global',
          regionLabel: isCn ? '国服' : '国际服'
        };
      }
      const activeMeta = cnStore.getActiveDefaultMeta();
      if (activeMeta && activeMeta.playerTag) {
        const tag = villageJsonAdapter.normalizeTag(activeMeta.playerTag);
        const isCn = activeMeta.region === 'cn' || cnStore.isCnAccount(tag);
        const cnMeta = isCn ? cnStore.getAccountMeta(tag) : null;
        return {
          tag,
          name: (cnMeta && cnMeta.playerName) || tag,
          isCn,
          region: isCn ? 'cn' : 'global',
          regionLabel: isCn ? '国服' : '国际服'
        };
      }
    } catch (e) {}
    return null;
  },

  _restoreSaved() {
    const ctx = this._getActiveAccountContext();
    this._loadedAccountKey = ctx ? (ctx.region + ':' + ctx.tag) : 'none';
    this._manualBuilderOverride = false;
    this.setData({ activeAccount: ctx });

    try {
      if (ctx) {
        if (ctx.isCn) {
          const cnRaw = cnStore.getRawJson(ctx.tag);
          if (cnRaw) {
            this._linkedCnTag = ctx.tag;
            this._rawExport = cnRaw;
            this._rebuildReport();
            return;
          }
        } else {
          const key = getExportStorageKey(ctx.tag);
          let saved = key ? wx.getStorageSync(key) : null;
          if (!saved || typeof saved !== 'object') {
            const legacy = wx.getStorageSync(LEGACY_STORAGE_KEY);
            if (legacy && typeof legacy === 'object' && villageJsonAdapter.normalizeTag(legacy.tag) === ctx.tag) {
              saved = legacy;
              try { wx.setStorageSync(key, legacy); } catch (e) {}
            }
          }
          if (saved && typeof saved === 'object') {
            this._linkedCnTag = '';
            this._rawExport = saved;
            this._rebuildReport();
            return;
          }
        }
        this._linkedCnTag = '';
        this._rawExport = null;
        this._allUnmaxed = [];
        this._allUpgradeSlots = [];
        this._magicRecs = null;
        this.setData({
          report: null,
          visibleUnmaxed: [],
          visibleUpgradeSlots: [],
          visibleMagicRecs: [],
          accountName: ctx.name,
          isLinkedCn: ctx.isCn,
          isViewingOtherAccount: false
        });
        return;
      }

      const legacy = wx.getStorageSync(LEGACY_STORAGE_KEY);
      if (legacy && typeof legacy === 'object') {
        this._linkedCnTag = legacy.tag && cnStore.isCnAccount(legacy.tag) ? legacy.tag : '';
        this._rawExport = legacy;
        this._rebuildReport();
        return;
      }
    } catch (e) {}

    this._linkedCnTag = '';
    this._rawExport = null;
    this._allUnmaxed = [];
    this._allUpgradeSlots = [];
    this._magicRecs = null;
    this.setData({ report: null, visibleUnmaxed: [], visibleUpgradeSlots: [], visibleMagicRecs: [] });
  },

  _resolveAccountDisplay(tag) {
    const norm = villageJsonAdapter.normalizeTag(tag);
    if (norm === '#DEMO19TH') {
      return { name: '19 本示例村庄', isCn: false };
    }
    if (norm) {
      const ctx = this.data.activeAccount || this._getActiveAccountContext();
      if (ctx && ctx.tag === norm) {
        return { name: ctx.name, isCn: ctx.isCn };
      }
      const cnMeta = cnStore.getAccountMeta(norm);
      if (cnMeta) {
        return { name: cnMeta.playerName || norm, isCn: true };
      }
    }
    return { name: norm || '', isCn: false };
  },

  _rebuildReport() {
    if (!this._rawExport) {
      this.setData({ report: null, visibleUnmaxed: [], visibleUpgradeSlots: [], visibleMagicRecs: [] });
      return;
    }
    try {
      let useBuilders = this.data.builderCount;
      if (!this._manualBuilderOverride) {
        const caps = detectSlotCapacities(this._rawExport, 6);
        useBuilders = caps.homeBuilders >= 6 ? 6 : 5;
      }
      const report = parseVillageExport(this._rawExport, {
        builderCount: useBuilders,
        goldPassDiscount: this.data.goldPassDiscount,
        useHelpers: this.data.useHelpers
      });
      this._allUnmaxed = report.unmaxedItems;
      this._allUpgradeSlots = report.upgradeSlots;
      this._magicRecs = report.magicRecs;
      const { unmaxedItems, upgradeSlots, magicRecs, ...summaryReport } = report;

      const reportTag = villageJsonAdapter.normalizeTag(report.tag);
      if (this._linkedCnTag && report.overallPct > 0 && reportTag === villageJsonAdapter.normalizeTag(this._linkedCnTag)) {
        cnStore.updateProgressPct(this._linkedCnTag, report.overallPct);
      }
      if (reportTag && reportTag !== '#DEMO19TH') {
        const sumKey = getSummaryStorageKey(reportTag);
        if (sumKey) {
          try {
            wx.setStorageSync(sumKey, {
              tag: reportTag,
              exportTs: Number((this._rawExport && this._rawExport.timestamp) || 0),
              overallPct: report.overallPct,
              totalBusy: report.totalBusy,
              totalCap: report.totalCap,
              idleSlotCount: report.idleSlotCount,
              timers: (report.activeUpgrades || []).map(u => ({
                name: u.name,
                fromLv: u.fromLv,
                toLv: u.toLv,
                finishAtMs: Number(u.finishAtMs || 0),
                effectiveTotalWallSec: Number(u.effectiveTotalWallSec || u.rawTimer || 0),
                rawTimer: Number(u.rawTimer || u.remSec || 0),
                stepTotalSec: Number(u.stepTotalSec || 0),
                trackLabel: u.trackLabel || ''
              }))
            });
          } catch (e) {}
        }
      }

      const disp = this._resolveAccountDisplay(reportTag);
      const ctx = this.data.activeAccount || this._getActiveAccountContext();
      const isViewingOtherAccount = !!(ctx && reportTag && reportTag !== '#DEMO19TH' && reportTag !== ctx.tag);

      const validTab = (summaryReport.upgradeTabs || []).some(t => t.key === this.data.activeUpgradeTab);
      const nextUpgradeTab = validTab ? this.data.activeUpgradeTab : 'all';

      // 若当前魔法推荐分栏为空，自动切到有推荐的分栏
      let nextMagicTab = this.data.magicTab || 'bld';
      if (magicRecs && (!magicRecs[nextMagicTab] || !magicRecs[nextMagicTab].length)) {
        nextMagicTab = ['bld', 'hero', 'lab'].find(k => magicRecs[k] && magicRecs[k].length > 0) || 'bld';
      }

      // 若尚未解锁第六工人，默认展开夜世界卡片方便查看进度
      const shouldCollapseBb = this._bbCollapseTouched
        ? this.data.collapseBuilderBase
        : !!(summaryReport.builderBase && summaryReport.builderBase.bob && summaryReport.builderBase.bob.unlocked);

      this.setData({
        builderCount: useBuilders,
        activeUpgradeTab: nextUpgradeTab,
        magicTab: nextMagicTab,
        collapseBuilderBase: shouldCollapseBb,
        report: summaryReport,
        townHallIcon: getTownHallIcon(report.th),
        accountName: disp.name,
        isLinkedCn: disp.isCn,
        isViewingOtherAccount
      }, () => {
        this._filterUpgradeSlots();
        this._filterMagicRecs();
        this._filterUnmaxed();
        this._startCountdownTicker();
      });
    } catch (e) {
      wx.showToast({ title: e.message || '解析失败', icon: 'none' });
    }
  },

  _filterUpgradeSlots() {
    const all = this._allUpgradeSlots || [];
    const tab = this.data.activeUpgradeTab || 'all';
    const filtered = (tab === 'all' ? all : all.filter(it => it.track === tab)).map(it => ({ ...it }));
    this.setData({ visibleUpgradeSlots: filtered });
  },

  _filterMagicRecs() {
    const map = this._magicRecs || {};
    const tab = this.data.magicTab || 'bld';
    const list = Array.isArray(map[tab]) ? map[tab].map(it => ({ ...it })) : [];
    this.setData({ visibleMagicRecs: list });
  },

  _filterUnmaxed() {
    const all = this._allUnmaxed || [];
    const cat = this.data.activeCat;
    const filtered = cat === 'all' ? all : all.filter(it => it.cat === cat);
    const totalUnits = filtered.reduce((acc, it) => acc + (it.count || 1), 0);
    this.setData({
      visibleUnmaxed: filtered.slice(0, 120),
      totalUnmaxedGroups: filtered.length,
      totalUnmaxedUnits: totalUnits
    });
  },

  onSelectGoldPass(e) {
    const discount = Number(e.currentTarget.dataset.discount);
    if (![0, 10, 15, 20].includes(discount) || discount === this.data.goldPassDiscount) return;
    haptics.tap();
    saveBoostPrefs(discount, this.data.useHelpers);
    this.setData({ goldPassDiscount: discount }, () => this._rebuildReport());
  },

  onToggleUseHelpers() {
    haptics.tap();
    const next = !this.data.useHelpers;
    saveBoostPrefs(this.data.goldPassDiscount, next);
    this.setData({ useHelpers: next }, () => {
      this._rebuildReport();
      this._syncCurrentAccountCloudReminders();
    });
  },

  _syncCurrentAccountCloudReminders() {
    try {
      const reportTag = this.data.report && villageJsonAdapter.normalizeTag(this.data.report.tag);
      if (!reportTag || reportTag === '#DEMO19TH' || !this._rawExport) return;
      upgradeAlertService.syncAccountUpgradesToCloud(
        reportTag,
        this.data.accountName || reportTag,
        this.data.isLinkedCn ? 'cn' : 'global',
        this._rawExport
      );
    } catch (e) {}
  },

  onCalibrateSlot(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const slot = this.data.visibleUpgradeSlots && this.data.visibleUpgradeSlots[idx];
    if (!slot || slot.status !== 'busy') return;
    const report = this.data.report;
    const reportTag = report && villageJsonAdapter.normalizeTag(report.tag);
    if (!reportTag) return;
    haptics.tap();

    const exportTs = Number(slot.exportTs || 0);
    const apprenticeLv = Number((report && report.apprenticeLv) || 0);
    const labAssistantLv = Number((report && report.labAssistantLv) || 0);
    const actions = [];

    if (slot.track === 'builder') {
      if (apprenticeLv > 0) {
        actions.push({
          label: '记一次学徒加速 (-' + apprenticeLv + '小时)',
          run: () => {
            upgradeBoostEngine.addOneOffBoost(reportTag, exportTs, slot.key, apprenticeLv * 3600);
            return '已记学徒加速 -' + apprenticeLv + '小时';
          }
        });
        actions.push({
          label: slot.isRecurrent
            ? '取消本项学徒常驻推算'
            : ('设为学徒常驻 (每23h省' + apprenticeLv + '时)'),
          run: () => {
            const sibKeys = (this._allUpgradeSlots || [])
              .filter(s => s.status === 'busy' && s.track === 'builder')
              .map(s => s.key);
            upgradeBoostEngine.setRecurrentOverride(reportTag, exportTs, slot.key, !slot.isRecurrent, sibKeys);
            return slot.isRecurrent ? '已取消学徒常驻' : '已开启学徒常驻推算';
          }
        });
      }
      actions.push({
        label: '记一瓶工人药水 (全部工人 -9小时)',
        run: () => {
          const bKeys = (this._allUpgradeSlots || [])
            .filter(s => s.status === 'busy' && s.track === 'builder')
            .map(s => s.key);
          upgradeBoostEngine.addBatchBoost(reportTag, exportTs, bKeys, upgradeBoostEngine.BUILDER_POTION_SAVE_SEC);
          return '全部建筑工人已减 9 小时';
        }
      });
    } else if (slot.track === 'lab') {
      if (labAssistantLv > 0) {
        actions.push({
          label: '记一次实验助手加速 (-' + labAssistantLv + '小时)',
          run: () => {
            upgradeBoostEngine.addOneOffBoost(reportTag, exportTs, slot.key, labAssistantLv * 3600);
            return '已记实验助手加速 -' + labAssistantLv + '小时';
          }
        });
        actions.push({
          label: slot.isRecurrent
            ? '取消实验助手常驻推算'
            : ('设为实验助手常驻 (每23h省' + labAssistantLv + '时)'),
          run: () => {
            const sibKeys = (this._allUpgradeSlots || [])
              .filter(s => s.status === 'busy' && s.track === 'lab')
              .map(s => s.key);
            upgradeBoostEngine.setRecurrentOverride(reportTag, exportTs, slot.key, !slot.isRecurrent, sibKeys);
            return slot.isRecurrent ? '已取消实验助手常驻' : '已开启实验助手常驻推算';
          }
        });
      }
      actions.push({
        label: '记一瓶研究药水 (-23小时)',
        run: () => {
          upgradeBoostEngine.addOneOffBoost(reportTag, exportTs, slot.key, upgradeBoostEngine.RESEARCH_POTION_SAVE_SEC);
          return '实验室已减 23 小时';
        }
      });
    } else {
      actions.push({
        label: '手动提前 6 小时',
        run: () => {
          upgradeBoostEngine.addOneOffBoost(reportTag, exportTs, slot.key, 6 * 3600);
          return '已提前 6 小时';
        }
      });
    }

    actions.push({
      label: '手动提前 1 小时',
      run: () => {
        upgradeBoostEngine.addOneOffBoost(reportTag, exportTs, slot.key, 3600);
        return '已提前 1 小时';
      }
    });

    if (slot.hasManualCalibration) {
      actions.push({
        label: '重置本项加速校正',
        run: () => {
          upgradeBoostEngine.resetItemCalibration(reportTag, exportTs, slot.key);
          return '已恢复原始 JSON 倒计时';
        }
      });
    }

    wx.showActionSheet({
      itemList: actions.map(a => a.label),
      success: (res) => {
        const picked = actions[res.tapIndex];
        if (!picked) return;
        const msg = picked.run();
        this._rebuildReport();
        this._refreshCrossFinishedCount();
        this._syncCurrentAccountCloudReminders();
        wx.showToast({ title: msg || '已校正完工时间', icon: 'none' });
      }
    });
  },

  onSelectMagicTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.magicTab) return;
    haptics.tap();
    this.setData({ magicTab: tab }, () => this._filterMagicRecs());
  },

  onToggleMagicCollapse() {
    haptics.tap();
    this.setData({ collapseMagic: !this.data.collapseMagic });
  },

  onToggleBuilderBaseCollapse() {
    haptics.tap();
    this._bbCollapseTouched = true;
    this.setData({ collapseBuilderBase: !this.data.collapseBuilderBase });
  },

  _refreshCrossFinishedCount() {
    try {
      const s = upgradeAlertService.getHomeAlertSummary();
      const cnt = s ? Number(s.finishedCount || 0) : 0;
      if (cnt !== this.data.crossFinishedCount) {
        this.setData({ crossFinishedCount: cnt });
      }
    } catch (e) {}
  },

  onOpenUpgradeAlerts() {
    haptics.tap();
    const tag = this.data.report && this.data.report.tag && this.data.report.tag !== '#DEMO19TH'
      ? encodeURIComponent(this.data.report.tag)
      : '';
    wx.navigateTo({ url: '/pages/toolbox/upgrade-alerts/index' + (tag ? ('?tag=' + tag) : '') });
  },

  async onAddSlotCalendar(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const slot = this.data.visibleUpgradeSlots && this.data.visibleUpgradeSlots[idx];
    if (!slot || slot.status !== 'busy') return;
    haptics.tap();
    const exportTs = Number(slot.exportTs || 0);
    const rawTimer = Number(slot.rawTimer || 0);
    const finishAtMs = Number(slot.finishAtMs || 0) > 1000000000000
      ? Number(slot.finishAtMs)
      : (exportTs > 1000000000 ? (exportTs + rawTimer) * 1000 : (Date.now() + Number(slot.remSec || 0) * 1000));
    const reportTag = (this.data.report && this.data.report.tag) || '';
    const isCn = !!this.data.isLinkedCn;
    const item = {
      uid: villageJsonAdapter.normalizeTag(reportTag) + '|' + exportTs + '|' + slot.key,
      tag: reportTag,
      accountName: this.data.accountName || reportTag,
      regionLabel: isCn ? '国服' : '国际服',
      trackLabel: slot.trackLabel || '升级',
      name: slot.name,
      lvBadge: slot.lvBadge || ('Lv.' + slot.fromLv + '→' + slot.toLv),
      finishAtMs
    };
    try {
      const res = await upgradeAlertService.addUpgradeToCalendar(item);
      if (res && res.ok) {
        this.setData({ [`visibleUpgradeSlots[${idx}].calendarAdded`]: true });
        wx.showToast({ title: '已加入手机日历提醒', icon: 'success' });
      } else if (res && res.authDenied) {
        wx.showModal({
          title: '需要日历写入权限',
          content: '你之前拒绝了写入日历权限，前往设置开启后即可到点准时响铃提醒。',
          confirmText: '去开启',
          success: (m) => { if (m.confirm) wx.openSetting({}); }
        });
      }
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '添加失败', icon: 'none' });
    }
  },

  onOpenProgressPoster() {
    haptics.tap();
    const tag = this.data.report && this.data.report.tag && this.data.report.tag !== '#DEMO19TH'
      ? encodeURIComponent(this.data.report.tag)
      : '';
    const url = '/pages/toolbox/share-poster/index?mode=progress' + (tag ? ('&tag=' + tag) : '');
    wx.navigateTo({ url });
  },

  onSelectUpgradeTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeUpgradeTab) return;
    haptics.tap();
    this.setData({ activeUpgradeTab: tab }, () => this._filterUpgradeSlots());
  },

  onSelectBuilders(e) {
    const n = Number(e.currentTarget.dataset.count) || 6;
    if (n === this.data.builderCount) return;
    haptics.tap();
    this._manualBuilderOverride = true;
    this.setData({ builderCount: n }, () => this._rebuildReport());
  },

  onSelectCat(e) {
    const cat = e.currentTarget.dataset.cat;
    if (!cat) return;
    haptics.tap();
    const next = cat === this.data.activeCat ? 'all' : cat;
    this.setData({ activeCat: next }, () => this._filterUnmaxed());
  },

  onSelectUnmaxedTab(e) {
    const cat = e.currentTarget.dataset.cat;
    if (!cat || cat === this.data.activeCat) return;
    haptics.tap();
    this.setData({ activeCat: cat }, () => this._filterUnmaxed());
  },

  onUpgradeIconError(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.visibleUpgradeSlots && this.data.visibleUpgradeSlots[idx];
    if (!item) return;
    const nextUrl = item.fallbackIconUrl && item.fallbackIconUrl !== item.iconUrl ? item.fallbackIconUrl : '';
    this.setData({ [`visibleUpgradeSlots[${idx}].iconUrl`]: nextUrl });
  },

  onMagicIconError(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.visibleMagicRecs && this.data.visibleMagicRecs[idx];
    if (!item) return;
    const nextUrl = item.fallbackIconUrl && item.fallbackIconUrl !== item.iconUrl ? item.fallbackIconUrl : '';
    this.setData({ [`visibleMagicRecs[${idx}].iconUrl`]: nextUrl });
  },

  onUnmaxedIconError(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.visibleUnmaxed && this.data.visibleUnmaxed[idx];
    if (!item) return;
    const nextUrl = item.fallbackIconUrl && item.fallbackIconUrl !== item.iconUrl ? item.fallbackIconUrl : '';
    this.setData({ [`visibleUnmaxed[${idx}].iconUrl`]: nextUrl });
  },

  onOpenCollections() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/toolbox/collections/index' });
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
      previewReport = parseVillageExport(obj, {
        builderCount: this.data.builderCount,
        goldPassDiscount: this.data.goldPassDiscount,
        useHelpers: this.data.useHelpers
      });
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

    const ctx = this.data.activeAccount || this._getActiveAccountContext();
    const expectedTag = (ctx && ctx.tag) || (this.data.report && this.data.report.tag ? villageJsonAdapter.normalizeTag(this.data.report.tag) : '');
    const nextTag = obj.tag ? villageJsonAdapter.normalizeTag(obj.tag) : '';
    const nextDisp = this._resolveAccountDisplay(nextTag);
    const nextLabel = nextDisp.name && nextDisp.name !== nextTag ? `${nextDisp.name} (${nextTag})` : (nextTag || '未标明标签');
    const isDiffAccount = !!(expectedTag && expectedTag !== '#DEMO19TH' && nextTag && nextTag !== expectedTag);

    const title = isDiffAccount ? '剪贴板账号与当前账号不一致' : '确认导入该村庄进度？';
    const expectedName = (ctx && ctx.name) || this.data.accountName || expectedTag;
    const content = isDiffAccount
      ? `当前绑定账号：${expectedName} (${expectedTag})\n剪贴板中账号：${nextLabel}（TH${previewReport.th} · ${previewReport.overallPct}%）\n\n确认要导入并查看剪贴板中的账号吗？（各账号进度独立保存，不会覆盖原账号）`
      : `账号：${nextLabel}\n大本：TH${previewReport.th}  全村进度：${previewReport.overallPct}%\n正在升级：${previewReport.totalBusy} 项`;

    wx.showModal({
      title,
      content,
      confirmText: isDiffAccount ? '导入查看' : '确认导入',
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
      const report = parseVillageExport(obj, {
        builderCount: this.data.builderCount,
        goldPassDiscount: this.data.goldPassDiscount,
        useHelpers: this.data.useHelpers
      });
      const normTag = villageJsonAdapter.normalizeTag(obj.tag);
      this._rawExport = obj;
      this._manualBuilderOverride = false;

      if (normTag && normTag !== '#DEMO19TH') {
        const isCn = cnStore.isCnAccount(normTag);
        if (isCn) {
          this._linkedCnTag = normTag;
          cnStore.upsertFromJson(obj, { playerTag: normTag });
          if (report && report.overallPct > 0) {
            cnStore.updateProgressPct(normTag, report.overallPct);
          }
        } else {
          this._linkedCnTag = '';
          const storageKey = getExportStorageKey(normTag);
          try { wx.setStorageSync(storageKey, obj); } catch (e) {}
        }
        upgradeAlertService.clearHandledForTag(normTag);
        const disp = this._resolveAccountDisplay(normTag);
        upgradeAlertService.syncAccountUpgradesToCloud(normTag, disp.name || normTag, isCn ? 'cn' : 'global', obj);
      }

      this.setData({ activeCat: 'all', activeUpgradeTab: 'all', importError: '' }, () => {
        this._rebuildReport();
        this._refreshCrossFinishedCount();
      });
      wx.showToast({ title: '全村进度已更新', icon: 'success' });
      return true;
    } catch (e) {
      const msg = e.message && e.message.includes('JSON') ? 'JSON 格式有误，请完整复制游戏导出数据' : (e.message || '解析失败');
      this.setData({ importError: msg });
      wx.showToast({ title: msg, icon: 'none' });
      return false;
    }
  },

  onBackToActiveAccount() {
    haptics.tap();
    this._restoreSaved();
  },

  onLoadSample() {
    this._rawExport = SAMPLE_EXPORT;
    this._linkedCnTag = '';
    this._manualBuilderOverride = false;
    this.setData({ activeCat: 'all', activeUpgradeTab: 'all' }, () => this._rebuildReport());
    wx.showToast({ title: '已载入 19 本示例数据', icon: 'none' });
  },

  onClearSaved() {
    const reportTag = this.data.report && villageJsonAdapter.normalizeTag(this.data.report.tag);
    if (reportTag === '#DEMO19TH') {
      this._restoreSaved();
      return;
    }
    if (reportTag && cnStore.isCnAccount(reportTag)) {
      wx.showToast({ title: '国服账号数据请在「账号管理」中管理', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '清除进度数据',
      content: '确认清除当前账号本地保存的村庄导出 JSON 吗？',
      success: (res) => {
        if (!res.confirm) return;
        const key = getExportStorageKey(reportTag);
        if (key) {
          try { wx.removeStorageSync(key); } catch (e) {}
        }
        const sumKey = getSummaryStorageKey(reportTag);
        if (sumKey) {
          try { wx.removeStorageSync(sumKey); } catch (e) {}
        }
        try {
          const legacy = wx.getStorageSync(LEGACY_STORAGE_KEY);
          if (legacy && villageJsonAdapter.normalizeTag(legacy.tag) === reportTag) {
            wx.removeStorageSync(LEGACY_STORAGE_KEY);
          }
        } catch (e) {}
        this._restoreSaved();
      }
    });
  }
});
