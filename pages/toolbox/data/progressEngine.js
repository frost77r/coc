'use strict';
// 全村进度核心分析引擎（供 village-progress 与 share-poster「村庄进度体检单」共同复用）

const { translateItemName } = require('../../../utils/cocI18n');
const villageMeta = require('./villageMeta');
const builderMeta = require('./builderMeta');
const iconService = require('../../../utils/cocIconService');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const upgradeBoostEngine = require('../../../utils/upgradeBoostEngine');

const { getIconByType, getTownHallIcon, getBuildingLevelIcon, getBuilderBaseLevelIcon } = iconService;

const CAT_DEFS = [
  { key: 'bld', label: '建筑', iconType: 'townhalls', iconName: '19', badge: '建' },
  { key: 'wall', label: '城墙', iconType: 'village', iconName: 'Wall', badge: '墙' },
  { key: 'trap', label: '陷阱', iconType: 'village', iconName: 'Bomb', badge: '陷' },
  { key: 'hero', label: '英雄', iconType: 'heroes', iconName: 'Barbarian King', badge: '英' },
  { key: 'lab', label: '实验室', iconType: 'troops', iconName: 'Barbarian', badge: '研' },
  { key: 'pet', label: '战宠', iconType: 'pets', iconName: 'L.A.S.S.I', badge: '宠' }
];

// 本地量化透明 PNG（避免微信真机 <image> 对本地 .webp 不解码问题）
const CRAFTED_DEFENSE_ICONS = {
  'Hot Candle': '/pages/toolbox/assets/crafted-hot-candle.png',
  'Hero Hunter': '/pages/toolbox/assets/crafted-hero-hunter.png',
  'Cake-A-Pult': '/pages/toolbox/assets/crafted-cake-a-pult.png',
  // Season 5（2026-12-31 起）：火箭炮 / 迷你亡灵巢穴 / 哥布林发射器
  'Rocket Artillery': '/pages/toolbox/assets/crafted-rocket-artillery.png',
  'Mini-Minion Hive': '/pages/toolbox/assets/crafted-mini-minion-hive.png',
  'Goblin Thrower': '/pages/toolbox/assets/crafted-goblin-thrower.png'
};

const HELPER_ICONS = {
  "Builder's Apprentice": '/pages/toolbox/assets/helper-apprentice.png',
  'Lab Assistant': '/pages/toolbox/assets/helper-lab-assistant.png',
  'Alchemist': '/pages/toolbox/assets/helper-alchemist.png'
};

const CRAFTING_STATION_ICON = '/pages/toolbox/assets/crafted-station.png';

function formatCostShort(n) {
  const v = Math.round(Number(n) || 0);
  if (v <= 0) return '0';
  if (v >= 100000000) return (v / 100000000).toFixed(2) + '亿';
  if (v >= 10000) return Math.round(v / 10000) + '万';
  return String(v);
}

function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s === 0) return '已完工 · 空闲';
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return days + '天' + (hours > 0 ? (hours + '时') : '');
  if (hours > 0) return hours + '时' + (mins > 0 ? (mins + '分') : '');
  return Math.max(1, mins) + '分钟';
}

function formatLiveCountdown(sec) {
  return villageJsonAdapter.formatPreciseCountdown(sec, '已完工 · 空闲');
}

function calcUpgradeTimePct(remSec, rawTimerSec, totalTimeSec, elapsedSec) {
  if (remSec <= 0) return 100;
  const rawTimer = Math.max(1, Number(rawTimerSec || 0));
  if (totalTimeSec > 0) {
    const denom = Math.max(totalTimeSec, rawTimer);
    return Math.min(99, Math.max(1, Math.round(((denom - remSec) / denom) * 100)));
  }
  const passed = Math.max(0, Number(elapsedSec || 0));
  return Math.min(99, Math.max(1, Math.round((passed / rawTimer) * 100)));
}

function formatDays(sec, effectiveWorkers) {
  const s = Math.max(0, Number(sec) || 0);
  if (s === 0) return '0天';
  const d = s / 86400 / Math.max(0.1, effectiveWorkers || 1);
  if (d < 1) return Math.ceil(d * 24) + '时';
  return (d >= 10 ? Math.round(d) : d.toFixed(1)) + '天';
}

function getMetaIcon(meta, level) {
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
    return getBuildingLevelIcon ? getBuildingLevelIcon(meta.e, level) : getIconByType('village', meta.e);
  }
  if (meta.c === 'lab') {
    const name = meta.e;
    return getIconByType(/Spell$/.test(name) ? 'spells' : (/Siege|Wrecker|Blimp|Slammer|Launcher|Drill|Flinger|Wagon|Barracks/.test(name) ? 'sieges' : 'troops'), name);
  }
  return '';
}

function getBuilderBaseIcon(secKey, id, level) {
  if (secKey === 'heroes2') {
    return Number(id) === 28000005 ? getIconByType('heroes', 'Battle Copter') : getIconByType('heroes', 'Battle Machine');
  }
  if (secKey === 'units2') {
    return getIconByType('troops', 'Raged Barbarian');
  }
  return getBuilderBaseLevelIcon ? getBuilderBaseLevelIcon(id, level) : getIconByType('village', "Builder's Hut");
}

function detectSlotCapacities(rawObj, fallbackBuilders) {
  const blds = Array.isArray(rawObj.buildings) ? rawObj.buildings : [];
  let builderHuts = 0;
  let hasBob = 0;
  let hasLab = false;
  let hasPetHouse = false;

  blds.forEach(b => {
    if (!b) return;
    const id = Number(b.data);
    const cnt = Math.max(1, Number(b.cnt || 1));
    if (id === 1000015) builderHuts += cnt;
    else if (id === 1000064) hasBob += cnt;
    else if (id === 1000007) hasLab = true;
    else if (id === 1000068) hasPetHouse = true;
  });

  const detectedHomeBuilders = builderHuts > 0
    ? Math.min(6, Math.max(1, builderHuts + (hasBob > 0 ? 1 : 0)))
    : (fallbackBuilders || 6);

  const blds2 = Array.isArray(rawObj.buildings2) ? rawObj.buildings2 : [];
  let bbBuilders = 0;
  let hasBbLab = false;
  blds2.forEach(b => {
    if (!b) return;
    const id = Number(b.data);
    if (id === 1000040) bbBuilders += 1;
    else if (id === 1000065) bbBuilders += 1;
    else if (id === 1000046) hasBbLab = true;
  });

  return {
    homeBuilders: detectedHomeBuilders,
    hasLab: hasLab || (Array.isArray(rawObj.units) && rawObj.units.length > 0),
    hasPetHouse: hasPetHouse || (Array.isArray(rawObj.pets) && rawObj.pets.length > 0),
    bbBuilders: Math.min(2, bbBuilders),
    hasBbLab
  };
}

/**
 * 解析游戏导出 JSON 为全村进度 2.0 报告
 * @param {object} rawObj
 * @param {number|object} builderCountOrOpts 支持传数字(旧签名)或 { builderCount, goldPassDiscount, useHelpers }
 */
function parseVillageExport(rawObj, builderCountOrOpts) {
  if (!rawObj || typeof rawObj !== 'object') {
    throw new Error('无效的 JSON 数据');
  }
  const opts = typeof builderCountOrOpts === 'object' && builderCountOrOpts !== null
    ? builderCountOrOpts
    : { builderCount: Number(builderCountOrOpts) || 0 };

  const goldPassDiscount = [0, 10, 15, 20].includes(Number(opts.goldPassDiscount)) ? Number(opts.goldPassDiscount) : 0;
  const useHelpers = opts.useHelpers !== false;
  const discountFactor = (100 - goldPassDiscount) / 100;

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

  const caps = detectSlotCapacities(rawObj, opts.builderCount);
  const effectiveBuilders = opts.builderCount || caps.homeBuilders || 6;

  // 解析村落助手等级（用于真实工期加速换算）
  const helpers = villageJsonAdapter.parseHelpers(rawObj.helpers).map(h => ({
    ...h,
    iconUrl: HELPER_ICONS[h.enName] || ''
  }));
  const apprenticeObj = helpers.find(h => h.enName === "Builder's Apprentice");
  const labAssistantObj = helpers.find(h => h.enName === 'Lab Assistant');
  const apprenticeLv = apprenticeObj ? Number(apprenticeObj.lvl || 0) : 0;
  const labAssistantLv = labAssistantObj ? Number(labAssistantObj.lvl || 0) : 0;

  // 有效工人速率：建筑工徒每天额外节省 apprenticeLv 小时，相当于增加 apprenticeLv/24 个工人
  // 研究助理每天额外节省 labAssistantLv 小时，相当于实验室速率变为 1 + labAssistantLv/24
  const builderSpeedRate = effectiveBuilders + (useHelpers && apprenticeLv > 0 ? (apprenticeLv / 24) : 0);
  const labSpeedRate = 1 + (useHelpers && labAssistantLv > 0 ? (labAssistantLv / 24) : 0);

  const exportTs = Number(rawObj.timestamp || 0);
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const elapsedSec = exportTs > 1000000000 ? Math.max(0, nowSec - exportTs) : 0;
  const speedHelpers = upgradeBoostEngine.extractSpeedHelpers(rawObj);
  const calibrations = upgradeBoostEngine.getAccountCalibrations(rawObj.tag, exportTs);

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
  const activeUpgradeKeys = new Set();
  const unmaxedGroupMap = {};
  const magicCandidateMap = {};
  let totalDoneLv = 0;
  let totalAllLv = 0;
  let totalGold = 0;
  let totalElixir = 0;
  let totalDark = 0;
  let builderTimeSec = 0;
  let labTimeSec = 0;
  let petTimeSec = 0;
  let heroTotalLv = 0;

  // 预处理城墙分批满级上限（例如 19 本当前仅开放 150 块升至 20 级，其余 200 块上限为 19 级）
  const wallCap = villageMeta.WALL_TOP_LEVEL_CAP && villageMeta.WALL_TOP_LEVEL_CAP[th];
  const wallSlices = [];
  if (wallCap && Array.isArray(rawObj.buildings)) {
    const rawWalls = [];
    let alreadyAtTop = 0;
    rawObj.buildings.forEach((b, idx) => {
      if (!b || Number(b.data) !== 1000010) return;
      const lv = Number(b.lvl != null ? b.lvl : (b.level || 0));
      const cnt = Math.max(1, Number(b.cnt || 1));
      if (lv >= wallCap.level) alreadyAtTop += cnt;
      rawWalls.push({ entry: b, idx, curLv: lv, cnt });
    });
    rawWalls.sort((a, b) => b.curLv - a.curLv);
    let topSlotsLeft = Math.max(0, wallCap.maxCount - alreadyAtTop);
    rawWalls.forEach(w => {
      if (w.curLv >= wallCap.level) {
        wallSlices.push({ entry: w.entry, idx: w.idx, curLv: w.curLv, cnt: w.cnt, targetMaxLv: wallCap.level });
      } else if (topSlotsLeft > 0) {
        const toTop = Math.min(w.cnt, topSlotsLeft);
        topSlotsLeft -= toTop;
        wallSlices.push({ entry: w.entry, idx: w.idx, curLv: w.curLv, cnt: toTop, targetMaxLv: wallCap.level });
        if (w.cnt > toTop) {
          wallSlices.push({ entry: w.entry, idx: w.idx, curLv: w.curLv, cnt: w.cnt - toTop, targetMaxLv: wallCap.fallbackLevel });
        }
      } else {
        wallSlices.push({ entry: w.entry, idx: w.idx, curLv: w.curLv, cnt: w.cnt, targetMaxLv: wallCap.fallbackLevel });
      }
    });
  }

  function processItemSlice(secKey, entry, idx, id, meta, curLv, cnt, targetMaxLvOverride) {
    const calc = villageMeta.calcRemainingForItem(meta, curLv, th, cnt, targetMaxLvOverride);
    if (calc.maxLv <= 0) return;

    const discountedCost = Math.round(calc.cost * discountFactor);
    const discountedTime = Math.round(calc.timeSec * discountFactor);

    const displayName = meta.n === meta.e ? translateItemName(meta.e) : meta.n;
    const cs = catStats[meta.c];
    if (cs) {
      cs.doneLv += calc.doneLv;
      cs.totalLv += calc.totalLv;
      cs.timeSec += discountedTime;
      if (meta.r === 'g') cs.costGold += discountedCost;
      else if (meta.r === 'e') cs.costElixir += discountedCost;
      else if (meta.r === 'd') cs.costDark += discountedCost;
    }

    totalDoneLv += calc.doneLv;
    totalAllLv += calc.totalLv;
    if (meta.r === 'g') totalGold += discountedCost;
    else if (meta.r === 'e') totalElixir += discountedCost;
    else if (meta.r === 'd') totalDark += discountedCost;

    if (meta.c === 'lab') labTimeSec += discountedTime;
    else if (meta.c === 'pet') petTimeSec += discountedTime;
    else if (meta.c !== 'wall') builderTimeSec += discountedTime;

    const isUpgrading = Boolean(entry.timer && Number(entry.timer) > 0);
    if (isUpgrading) {
      activeUpgradeKeys.add(id + '_' + curLv);
      const itemKey = secKey + '_' + id + '_' + idx;
      const track = meta.c === 'lab' ? 'lab' : (meta.c === 'pet' ? 'pet' : 'builder');
      const trackLabel = track === 'lab' ? '实验室' : (track === 'pet' ? '战宠' : (secKey === 'heroes' ? '英雄·工人' : (secKey === 'guardians' ? '守护者·工人' : '建筑工人')));
      const timing = upgradeBoostEngine.computeSlotTiming({
        rawTimer: Number(entry.timer),
        exportTs,
        nowMs,
        track,
        jsonRecurrent: !!entry.helper_recurrent,
        speedHelpers,
        useHelpers,
        calibration: calibrations[itemKey]
      });
      const stepTotalSec = villageMeta.getSingleStepTimeSec ? villageMeta.getSingleStepTimeSec(meta, curLv) : 0;
      const timePct = calcUpgradeTimePct(timing.remSec, timing.effectiveTotalWallSec, stepTotalSec, elapsedSec);
      activeUpgrades.push({
        key: itemKey,
        track,
        trackLabel,
        status: timing.done ? 'done' : 'busy',
        name: displayName,
        iconUrl: getMetaIcon(meta, curLv + 1),
        fallbackIconUrl: (meta.c === 'bld' || meta.c === 'wall' || meta.c === 'trap') ? getIconByType('village', meta.e) : '',
        iconBadge: meta.c === 'bld' ? '建' : (meta.c === 'wall' ? '墙' : (meta.c === 'trap' ? '陷' : (meta.c === 'hero' ? '英' : (meta.c === 'pet' ? '宠' : '研')))),
        fromLv: curLv,
        toLv: curLv + 1,
        lvBadge: 'Lv.' + curLv + '→' + (curLv + 1),
        subText: 'Lv.' + curLv + ' → Lv.' + (curLv + 1),
        helperTag: timing.helperTag,
        jsonRecurrent: !!entry.helper_recurrent,
        isRecurrent: timing.isRecurrent,
        applyRecurrent: timing.applyRecurrent,
        boostingNow: timing.boostingNow,
        helperLevel: timing.helperLevel,
        manualSavedSec: timing.manualSavedSec,
        savedTotalSec: timing.savedTotalSec,
        hasManualCalibration: timing.hasManualCalibration,
        remSec: timing.remSec,
        finishAtMs: timing.finishAtMs,
        effectiveTotalWallSec: timing.effectiveTotalWallSec,
        rawTimer: Number(entry.timer),
        stepTotalSec,
        exportTs,
        remText: formatLiveCountdown(timing.remSec),
        timePct,
        showProgress: true,
        done: timing.done
      });
    }

    if (curLv < calc.maxLv) {
      if (cs) cs.unmaxedCount += cnt;
      const groupKey = meta.c === 'wall'
        ? (meta.c + '_' + id + '_' + curLv + '_' + calc.maxLv)
        : (meta.c + '_' + id + '_' + curLv);
      if (!unmaxedGroupMap[groupKey]) {
        unmaxedGroupMap[groupKey] = {
          key: groupKey,
          id,
          cat: meta.c,
          name: displayName,
          meta,
          iconBadge: meta.c === 'bld' ? '建' : (meta.c === 'wall' ? '墙' : (meta.c === 'trap' ? '陷' : (meta.c === 'hero' ? '英' : (meta.c === 'pet' ? '宠' : '研')))),
          curLv,
          maxLv: calc.maxLv,
          resLabel: meta.r === 'g' ? '金币' : (meta.r === 'e' ? '圣水' : (meta.r === 'd' ? '黑油' : '')),
          resCode: meta.r,
          count: 0,
          doneLvSum: 0,
          maxLvSum: 0,
          cost: 0,
          timeSec: 0
        };
      }
      const grp = unmaxedGroupMap[groupKey];
      grp.count += cnt;
      grp.doneLvSum += curLv * cnt;
      grp.maxLvSum += calc.maxLv * cnt;
      grp.cost += discountedCost;
      grp.timeSec += discountedTime;

      // 收集魔法物品（书/锤）单步最优候选（排除正在升级中的条目，按单步耗时最高优先，去重同一建筑同一等级）
      if (meta.c !== 'wall' && !isUpgrading) {
        const step = villageMeta.getSingleStepUpgrade(meta, curLv);
        const stepTime = Math.round(step.timeSec * discountFactor);
        const stepCost = Math.round(step.cost * discountFactor);
        if (stepTime > 0) {
          const bucket = (meta.c === 'bld' || meta.c === 'trap')
            ? 'bld'
            : (meta.c === 'hero' ? 'hero' : 'lab');
          const mKey = bucket + '_' + id + '_' + curLv;
          if (!magicCandidateMap[mKey]) {
            magicCandidateMap[mKey] = {
              key: mKey,
              itemKey: id + '_' + curLv,
              bucket,
              cat: meta.c,
              name: displayName,
              iconUrl: getMetaIcon(meta, curLv + 1),
              fallbackIconUrl: (meta.c === 'bld' || meta.c === 'trap') ? getIconByType('village', meta.e) : '',
              iconBadge: meta.c === 'bld' ? '建' : (meta.c === 'trap' ? '陷' : (meta.c === 'hero' ? '英' : (meta.c === 'pet' ? '宠' : '研'))),
              lvBadge: 'Lv.' + curLv + '→' + (curLv + 1),
              idleCount: cnt,
              stepTimeSec: stepTime,
              stepTimeText: formatDuration(stepTime),
              stepCost,
              stepCostText: formatCostShort(stepCost),
              resLabel: meta.r === 'g' ? '金币' : (meta.r === 'e' ? '圣水' : (meta.r === 'd' ? '黑油' : '')),
              resCode: meta.r
            };
          } else {
            magicCandidateMap[mKey].idleCount += cnt;
          }
        }
      }
    }
  }

  if (wallSlices.length > 0) {
    const wallMeta = villageMeta.VILLAGE_META[1000010];
    if (wallMeta) {
      wallSlices.forEach(s => processItemSlice('buildings', s.entry, s.idx, 1000010, wallMeta, s.curLv, s.cnt, s.targetMaxLv));
    }
  }

  sections.forEach(secKey => {
    const arr = Array.isArray(rawObj[secKey]) ? rawObj[secKey] : [];
    arr.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const rawId = Number(entry.data);
      if (rawId === 1000097) return; // 精制台限时建筑单独解析
      if (wallCap && secKey === 'buildings' && rawId === 1000010) return; // 已按分批满级上限单独切分处理
      const lookupId = (secKey === 'guardians' && rawId >= 161000000 && rawId < 162000000)
        ? (107000000 + (rawId % 1000000))
        : rawId;
      const meta = villageMeta.VILLAGE_META[lookupId];
      if (!meta) return;
      const curLv = Number(entry.lvl != null ? entry.lvl : (entry.level || 0));
      const cnt = Math.max(1, Number(entry.cnt || 1));
      if (secKey === 'heroes') heroTotalLv += curLv;
      processItemSlice(secKey, entry, idx, lookupId, meta, curLv, cnt, null);
    });
  });

  // 魔法物品 Top 5 推荐（建筑·陷阱 / 英雄 / 实验室·战宠，已排除正在升级中的条目）
  const magicRecs = { bld: [], hero: [], lab: [] };
  Object.keys(magicCandidateMap).forEach(k => {
    const item = magicCandidateMap[k];
    if (magicRecs[item.bucket]) {
      const hasSiblingUpgrading = activeUpgradeKeys.has(item.itemKey);
      magicRecs[item.bucket].push({
        ...item,
        idleHint: hasSiblingUpgrading ? ('另余 ' + item.idleCount + ' 个空闲') : ''
      });
    }
  });
  ['bld', 'hero', 'lab'].forEach(bk => {
    magicRecs[bk].sort((a, b) => b.stepTimeSec - a.stepTimeSec || b.stepCost - a.stepCost);
    magicRecs[bk] = magicRecs[bk].slice(0, 5).map((it, i) => ({ ...it, rank: i + 1 }));
  });
  const hasMagicRecs = magicRecs.bld.length > 0 || magicRecs.hero.length > 0 || magicRecs.lab.length > 0;

  // 纳入夜世界正在升级项目
  const bbSections = [
    { key: 'buildings2', subTrack: 'bbBuilder', trackLabel: '夜世界建筑', badge: '夜' },
    { key: 'traps2', subTrack: 'bbBuilder', trackLabel: '夜世界陷阱', badge: '夜' },
    { key: 'heroes2', subTrack: 'bbBuilder', trackLabel: '夜世界英雄', badge: '英' },
    { key: 'units2', subTrack: 'bbLab', trackLabel: '星空实验室', badge: '研' }
  ];
  let bbBuilderUsed = 0;
  let bbLabUsed = 0;
  bbSections.forEach(sec => {
    const arr = Array.isArray(rawObj[sec.key]) ? rawObj[sec.key] : [];
    arr.forEach((entry, idx) => {
      if (!entry || !entry.timer || Number(entry.timer) <= 0) return;
      const id = Number(entry.data);
      const curLv = Number(entry.lvl != null ? entry.lvl : (entry.level || 0));
      const itemKey = sec.key + '_' + id + '_' + idx;
      const timing = upgradeBoostEngine.computeSlotTiming({
        rawTimer: Number(entry.timer),
        exportTs,
        nowMs,
        track: 'builderBase',
        jsonRecurrent: false,
        speedHelpers,
        useHelpers,
        calibration: calibrations[itemKey]
      });
      const timePct = calcUpgradeTimePct(timing.remSec, timing.effectiveTotalWallSec, 0, elapsedSec);
      if (sec.subTrack === 'bbLab') bbLabUsed += 1;
      else bbBuilderUsed += 1;
      activeUpgrades.push({
        key: itemKey,
        track: 'builderBase',
        subTrack: sec.subTrack,
        trackLabel: sec.trackLabel,
        status: timing.done ? 'done' : 'busy',
        name: villageJsonAdapter.resolveNameForId(id, sec.key),
        iconUrl: getBuilderBaseIcon(sec.key, id, curLv + 1),
        iconBadge: sec.badge,
        fromLv: curLv,
        toLv: curLv + 1,
        lvBadge: 'Lv.' + curLv + '→' + (curLv + 1),
        subText: 'Lv.' + curLv + ' → Lv.' + (curLv + 1),
        helperTag: timing.helperTag,
        manualSavedSec: timing.manualSavedSec,
        savedTotalSec: timing.savedTotalSec,
        hasManualCalibration: timing.hasManualCalibration,
        remSec: timing.remSec,
        finishAtMs: timing.finishAtMs,
        effectiveTotalWallSec: timing.effectiveTotalWallSec,
        rawTimer: Number(entry.timer),
        stepTotalSec: 0,
        exportTs,
        remText: formatLiveCountdown(timing.remSec),
        timePct,
        showProgress: true,
        done: timing.done
      });
    });
  });

  // 工艺台（限时精工防御）
  const craftedParsed = villageJsonAdapter.parseCraftedDefenses(rawObj.buildings || [], elapsedSec);
  const craftedDefenses = craftedParsed.defenses.map(d => ({
    ...d,
    iconUrl: CRAFTED_DEFENSE_ICONS[d.enName] || CRAFTING_STATION_ICON
  }));
  if (craftedParsed.activeTimers.length > 0) {
    craftedParsed.activeTimers.forEach(t => {
      activeUpgrades.push({
        ...t,
        track: 'crafted',
        trackLabel: '精制台',
        status: t.done ? 'done' : 'busy',
        lvBadge: 'Lv.' + t.fromLv + '→' + t.toLv,
        subText: 'Lv.' + t.fromLv + ' → Lv.' + t.toLv,
        helperTag: '',
        remText: formatLiveCountdown(t.remSec),
        rawTimer: Number(t.remSec || 0) + elapsedSec,
        stepTotalSec: 0,
        exportTs,
        timePct: t.done ? 100 : calcUpgradeTimePct(t.remSec, t.remSec + elapsedSec, 0, elapsedSec),
        showProgress: true,
        iconUrl: CRAFTING_STATION_ICON,
        iconBadge: '工'
      });
    });
  }

  // 工位汇总
  const builderOccupied = activeUpgrades.filter(u => u.track === 'builder').length;
  const builderBusy = activeUpgrades.filter(u => u.track === 'builder' && u.status === 'busy').length;
  const labOccupied = activeUpgrades.filter(u => u.track === 'lab').length;
  const labBusy = activeUpgrades.filter(u => u.track === 'lab' && u.status === 'busy').length;
  const petOccupied = activeUpgrades.filter(u => u.track === 'pet').length;
  const petBusy = activeUpgrades.filter(u => u.track === 'pet' && u.status === 'busy').length;
  const bbBusy = activeUpgrades.filter(u => u.track === 'builderBase' && u.status === 'busy').length;
  const craftedBusy = activeUpgrades.filter(u => u.track === 'crafted' && u.status === 'busy').length;

  const idleSlots = [];
  const builderCap = Math.max(effectiveBuilders, builderOccupied);
  for (let i = builderOccupied + 1; i <= builderCap; i++) {
    idleSlots.push({
      key: 'idle_builder_' + i,
      track: 'builder',
      trackLabel: '建筑工人',
      status: 'idle',
      name: '建筑工人 #' + i,
      iconUrl: getIconByType('village', "Builder's Hut"),
      iconBadge: '工',
      subText: '当前空闲，可安排升级',
      helperTag: '',
      remSec: 9e12 + i,
      remText: '空闲',
      done: false
    });
  }

  const labCap = caps.hasLab ? Math.max(1, labOccupied) : labOccupied;
  if (labCap > labOccupied) {
    idleSlots.push({
      key: 'idle_lab_1',
      track: 'lab',
      trackLabel: '实验室',
      status: 'idle',
      name: '实验室',
      iconUrl: getIconByType('village', 'Laboratory'),
      iconBadge: '研',
      subText: '当前空闲，可研究兵种/法术',
      helperTag: '',
      remSec: 9e12 + 20,
      remText: '空闲',
      done: false
    });
  }

  const petCap = caps.hasPetHouse ? Math.max(1, petOccupied) : petOccupied;
  if (petCap > petOccupied) {
    idleSlots.push({
      key: 'idle_pet_1',
      track: 'pet',
      trackLabel: '战宠小屋',
      status: 'idle',
      name: '战宠小屋',
      iconUrl: getIconByType('village', 'Pet House'),
      iconBadge: '宠',
      subText: '当前空闲，可升级战宠',
      helperTag: '',
      remSec: 9e12 + 30,
      remText: '空闲',
      done: false
    });
  }

  const bbBuilderCap = Math.max(caps.bbBuilders, bbBuilderUsed);
  const bbLabCap = caps.hasBbLab ? Math.max(1, bbLabUsed) : bbLabUsed;
  const bbCap = bbBuilderCap + bbLabCap;
  for (let i = bbBuilderUsed + 1; i <= bbBuilderCap; i++) {
    idleSlots.push({
      key: 'idle_bb_builder_' + i,
      track: 'builderBase',
      trackLabel: '夜世界建筑',
      status: 'idle',
      name: '夜世界工人 #' + i,
      iconUrl: getIconByType('village', "Builder's Hut"),
      iconBadge: '夜',
      subText: '夜世界建筑工位空闲',
      helperTag: '',
      remSec: 9e12 + 40 + i,
      remText: '空闲',
      done: false
    });
  }
  if (bbLabCap > bbLabUsed) {
    idleSlots.push({
      key: 'idle_bb_lab_1',
      track: 'builderBase',
      trackLabel: '星空实验室',
      status: 'idle',
      name: '星空实验室',
      iconUrl: getIconByType('village', 'Laboratory'),
      iconBadge: '研',
      subText: '夜世界研究工位空闲',
      helperTag: '',
      remSec: 9e12 + 50,
      remText: '空闲',
      done: false
    });
  }

  const statusRank = { busy: 0, done: 1, idle: 2 };
  const upgradeSlots = activeUpgrades.concat(idleSlots).sort((a, b) => {
    const rDiff = (statusRank[a.status] || 0) - (statusRank[b.status] || 0);
    if (rDiff !== 0) return rDiff;
    return a.remSec - b.remSec;
  });

  const totalBusy = builderBusy + labBusy + petBusy + bbBusy + craftedBusy;
  const totalCap = builderCap + labCap + petCap + bbCap + (craftedBusy > 0 ? craftedBusy : 0);
  const doneUpgradeCount = activeUpgrades.filter(u => u.status === 'done').length;
  const idleSlotCount = idleSlots.length + doneUpgradeCount;

  const upgradeTabs = [
    { key: 'all', label: '全部', countText: totalBusy + '/' + totalCap, hasIdle: idleSlotCount > 0 },
    { key: 'builder', label: '建筑工人', countText: builderBusy + '/' + builderCap, hasIdle: builderBusy < builderCap }
  ];
  if (labCap > 0) upgradeTabs.push({ key: 'lab', label: '实验室', countText: labBusy + '/' + labCap, hasIdle: labBusy < labCap });
  if (petCap > 0) upgradeTabs.push({ key: 'pet', label: '战宠', countText: petBusy + '/' + petCap, hasIdle: petBusy < petCap });
  if (bbCap > 0) upgradeTabs.push({ key: 'builderBase', label: '夜世界', countText: bbBusy + '/' + bbCap, hasIdle: bbBusy < bbCap });
  if (craftedParsed.activeTimers.length > 0) upgradeTabs.push({ key: 'crafted', label: '精制台', countText: String(craftedBusy), hasIdle: false });

  // 待升级明细（同类且同等级合并）
  const catLabelMap = {};
  CAT_DEFS.forEach(c => { catLabelMap[c.key] = c.label; });

  const unmaxedItems = Object.keys(unmaxedGroupMap).map(k => {
    const g = unmaxedGroupMap[k];
    const levelText = 'Lv.' + g.curLv + '/' + g.maxLv;
    const pct = g.maxLvSum > 0 ? Math.min(99, Math.max(1, Math.round((g.doneLvSum / g.maxLvSum) * 100))) : 0;
    return {
      key: g.key,
      cat: g.cat,
      catLabel: catLabelMap[g.cat] || '',
      name: g.name,
      iconUrl: getMetaIcon(g.meta, g.curLv),
      fallbackIconUrl: (g.cat === 'bld' || g.cat === 'wall' || g.cat === 'trap') ? getIconByType('village', g.meta.e) : '',
      iconBadge: g.iconBadge,
      count: g.count,
      curLv: g.curLv,
      maxLv: g.maxLv,
      isMultiLevel: false,
      levelText,
      pct,
      cost: g.cost,
      costText: formatCostShort(g.cost),
      resLabel: g.resLabel,
      resCode: g.resCode,
      timeSec: g.timeSec,
      timeText: g.timeSec > 0 ? formatDuration(g.timeSec) : (g.cat === 'wall' ? '仅需资源' : '即时升级')
    };
  });
  unmaxedItems.sort((a, b) => b.timeSec - a.timeSec || b.cost - a.cost);

  const unmaxedByCatCount = {};
  unmaxedItems.forEach(it => {
    unmaxedByCatCount[it.cat] = (unmaxedByCatCount[it.cat] || 0) + 1;
  });
  const unmaxedTabs = unmaxedItems.length > 0
    ? [{ key: 'all', label: '全部', count: unmaxedItems.length, countText: String(unmaxedItems.length), isMaxed: false }].concat(
        CAT_DEFS.filter(c => catStats[c.key] && catStats[c.key].totalLv > 0).map(c => {
          const cnt = unmaxedByCatCount[c.key] || 0;
          return {
            key: c.key,
            label: c.label,
            count: cnt,
            countText: cnt > 0 ? String(cnt) : '满',
            isMaxed: cnt === 0
          };
        })
      )
    : [];

  const overallPct = totalAllLv > 0 ? Number(((totalDoneLv / totalAllLv) * 100).toFixed(1)) : 0;
  const categories = CAT_DEFS.map(c => {
    const s = catStats[c.key];
    const pct = s.totalLv > 0 ? Number(((s.doneLv / s.totalLv) * 100).toFixed(1)) : 100;
    const workers = c.key === 'lab'
      ? labSpeedRate
      : (c.key === 'pet' ? 1 : builderSpeedRate);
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

  const syncTimeText = exportTs > 1000000000
    ? villageJsonAdapter.formatRelativeTime(exportTs * 1000)
    : '示例数据';
  const isStale = exportTs > 1000000000 && (elapsedSec >= 86400 || doneUpgradeCount > 0);
  let snapshotHint = '';
  if (rawObj.tag === '#DEMO19TH') {
    snapshotHint = '当前为 19 本演示快照，导入你的游戏 JSON 即可追踪真实进度';
  } else if (doneUpgradeCount > 0) {
    snapshotHint = '已有 ' + doneUpgradeCount + ' 项升级已完工 · 游戏内新开升级或加速后请重新导入 JSON';
  } else if (elapsedSec >= 86400) {
    snapshotHint = '快照导出于 ' + syncTimeText + ' · 游戏内数据有变化时需重新导入 JSON';
  } else {
    snapshotHint = '快照导出于 ' + syncTimeText + ' · 游戏内新开升级或加速后需重新导入';
  }

  const collections = villageJsonAdapter.parseCollections(rawObj);
  const builderBase = builderMeta.analyzeBuilderBase(rawObj);
  const equipmentCount = Array.isArray(rawObj.equipment) ? rawObj.equipment.length : 0;

  // 加速标签说明
  const boostParts = [];
  if (goldPassDiscount > 0) boostParts.push(goldPassDiscount + '%金票');
  if (useHelpers && (apprenticeLv > 0 || labAssistantLv > 0)) boostParts.push('助手加速');
  const boostSummaryText = boostParts.length ? ('已含 ' + boostParts.join(' + ')) : '原价无加成';

  return {
    tag: rawObj.tag || '未标明标签',
    th,
    detectedHomeBuilders: caps.homeBuilders,
    overallPct,
    heroTotalLv,
    equipmentCount,
    goldPassDiscount,
    useHelpers,
    apprenticeLv,
    labAssistantLv,
    speedHelpers,
    hasAnySpeedHelper: apprenticeLv > 0 || labAssistantLv > 0,
    boostSummaryText,
    builderDaysText: formatDays(builderTimeSec, builderSpeedRate),
    labDaysText: formatDays(labTimeSec, labSpeedRate),
    petDaysText: formatDays(petTimeSec, 1),
    totalGoldText: formatCostShort(totalGold),
    totalElixirText: formatCostShort(totalElixir),
    totalDarkText: formatCostShort(totalDark),
    syncTimeText,
    isStale,
    snapshotHint,
    craftedStationIcon: CRAFTING_STATION_ICON,
    craftedDefenses,
    helpers,
    collections,
    builderBase,
    magicRecs,
    hasMagicRecs,
    activeUpgrades,
    upgradeSlots,
    upgradeTabs,
    totalBusy,
    totalCap,
    idleSlotCount,
    doneUpgradeCount,
    categories,
    unmaxedTabs,
    unmaxedItems
  };
}

module.exports = {
  parseVillageExport,
  detectSlotCapacities,
  formatLiveCountdown,
  calcUpgradeTimePct,
  formatCostShort,
  formatDuration,
  formatDays
};
