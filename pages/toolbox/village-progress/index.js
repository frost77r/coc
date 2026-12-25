const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const { translateItemName } = require('../../../utils/cocI18n');
const villageMeta = require('../data/villageMeta');
const iconService = require('../../../utils/cocIconService');
const cnStore = require('../../../utils/cnAccountStore');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const { DEFAULT_PLAYER, VILLAGE_EXPORT_PREFIX, VILLAGE_SUMMARY_PREFIX } = require('../../../utils/storageKeys');
const { getIconByType, getTownHallIcon, getBuildingLevelIcon } = iconService;

const LEGACY_STORAGE_KEY = 'coc_village_export_v1';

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
  'Cake-A-Pult': '/pages/toolbox/assets/crafted-cake-a-pult.png'
};

const HELPER_ICONS = {
  "Builder's Apprentice": '/pages/toolbox/assets/helper-apprentice.png',
  'Lab Assistant': '/pages/toolbox/assets/helper-lab-assistant.png',
  'Alchemist': '/pages/toolbox/assets/helper-alchemist.png'
};

const CRAFTING_STATION_ICON = '/pages/toolbox/assets/crafted-station.png';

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

function getBuilderBaseIcon(secKey, id) {
  if (secKey === 'heroes2') {
    return Number(id) === 28000005 ? getIconByType('heroes', 'Battle Copter') : getIconByType('heroes', 'Battle Machine');
  }
  if (secKey === 'units2') {
    return getIconByType('troops', 'Raged Barbarian');
  }
  return getIconByType('village', "Builder's Hut");
}

const SAMPLE_EXPORT = {
  tag: '#DEMO19TH',
  timestamp: Math.floor(Date.now() / 1000),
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
function formatDays(sec, workers) {
  const s = Math.max(0, Number(sec) || 0);
  if (s === 0) return '0天';
  const d = s / 86400 / Math.max(1, workers || 1);
  if (d < 1) return Math.ceil(d * 24) + '时';
  return (d >= 10 ? Math.round(d) : d.toFixed(1)) + '天';
}

// 从 JSON 中检测主世界建筑工人数、夜世界建筑工人数及各类功能房是否存在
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
    if (id === 1000040) bbBuilders += 1; // 建筑大师小屋
    else if (id === 1000065) bbBuilders += 1; // O.T.T.O前哨站
    else if (id === 1000046) hasBbLab = true; // 星空实验室
  });

  return {
    homeBuilders: detectedHomeBuilders,
    hasLab: hasLab || (Array.isArray(rawObj.units) && rawObj.units.length > 0),
    hasPetHouse: hasPetHouse || (Array.isArray(rawObj.pets) && rawObj.pets.length > 0),
    bbBuilders: Math.min(2, bbBuilders),
    hasBbLab
  };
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

  const caps = detectSlotCapacities(rawObj, builderCount);
  const effectiveBuilders = builderCount || caps.homeBuilders || 6;

  const exportTs = Number(rawObj.timestamp || 0);
  const nowSec = Math.floor(Date.now() / 1000);
  const elapsedSec = exportTs > 1000000000 ? Math.max(0, nowSec - exportTs) : 0;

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
  const unmaxedGroupMap = {};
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
        const stepTotalSec = villageMeta.getSingleStepTimeSec ? villageMeta.getSingleStepTimeSec(meta, curLv) : 0;
        const timePct = calcUpgradeTimePct(remSec, entry.timer, stepTotalSec, elapsedSec);
        const track = meta.c === 'lab' ? 'lab' : (meta.c === 'pet' ? 'pet' : 'builder');
        const trackLabel = track === 'lab' ? '实验室' : (track === 'pet' ? '战宠' : (secKey === 'heroes' ? '英雄·工人' : (secKey === 'guardians' ? '守护者·工人' : '建筑工人')));
        activeUpgrades.push({
          key: secKey + '_' + id + '_' + idx,
          track,
          trackLabel,
          status: remSec === 0 ? 'done' : 'busy',
          name: displayName,
          iconUrl: getMetaIcon(meta, curLv + 1),
          fallbackIconUrl: (meta.c === 'bld' || meta.c === 'wall' || meta.c === 'trap') ? getIconByType('village', meta.e) : '',
          iconBadge: meta.c === 'bld' ? '建' : (meta.c === 'wall' ? '墙' : (meta.c === 'trap' ? '陷' : (meta.c === 'hero' ? '英' : (meta.c === 'pet' ? '宠' : '研')))),
          fromLv: curLv,
          toLv: curLv + 1,
          lvBadge: 'Lv.' + curLv + '→' + (curLv + 1),
          subText: 'Lv.' + curLv + ' → Lv.' + (curLv + 1),
          helperTag: entry.helper_recurrent ? '学徒常驻' : '',
          remSec,
          rawTimer: Number(entry.timer),
          stepTotalSec,
          exportTs,
          remText: formatLiveCountdown(remSec),
          timePct,
          showProgress: true,
          done: remSec === 0
        });
      }

      // 同类且同等级的未满级项按 (cat + id + curLv) 合并：消除重复拆行，同时保留各等级独立展示以对应各自等级图标
      if (curLv < calc.maxLv) {
        if (cs) cs.unmaxedCount += cnt;
        const groupKey = meta.c + '_' + id + '_' + curLv;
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
        grp.cost += calc.cost;
        grp.timeSec += calc.timeSec;
      }
    });
  });

  // 纳入夜世界正在升级项目（buildings2 / traps2 / heroes2 / units2）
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
      const remSec = Math.max(0, Number(entry.timer) - elapsedSec);
      const timePct = calcUpgradeTimePct(remSec, entry.timer, 0, elapsedSec);
      if (sec.subTrack === 'bbLab') bbLabUsed += 1;
      else bbBuilderUsed += 1;
      activeUpgrades.push({
        key: sec.key + '_' + id + '_' + idx,
        track: 'builderBase',
        subTrack: sec.subTrack,
        trackLabel: sec.trackLabel,
        status: remSec === 0 ? 'done' : 'busy',
        name: villageJsonAdapter.resolveNameForId(id, sec.key),
        iconUrl: getBuilderBaseIcon(sec.key, id),
        iconBadge: sec.badge,
        fromLv: curLv,
        toLv: curLv + 1,
        lvBadge: 'Lv.' + curLv + '→' + (curLv + 1),
        subText: 'Lv.' + curLv + ' → Lv.' + (curLv + 1),
        helperTag: '',
        remSec,
        rawTimer: Number(entry.timer),
        stepTotalSec: 0,
        exportTs,
        remText: formatLiveCountdown(remSec),
        timePct,
        showProgress: true,
        done: remSec === 0
      });
    });
  });

  // 工艺台（限时精工防御）与村落助手单独解析，绑定量化 PNG 图标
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
        trackLabel: '工艺台',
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
  const helpers = villageJsonAdapter.parseHelpers(rawObj.helpers).map(h => ({
    ...h,
    iconUrl: HELPER_ICONS[h.enName] || ''
  }));

  // 补齐空闲工位槽（保留已完工槽位 + 显式展示空闲槽位，绝不凭空消失）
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

  // 合并工位列表：按 升级中（剩余短优先） -> 已完工待更新 -> 空闲 排序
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
  if (labCap > 0) {
    upgradeTabs.push({ key: 'lab', label: '实验室', countText: labBusy + '/' + labCap, hasIdle: labBusy < labCap });
  }
  if (petCap > 0) {
    upgradeTabs.push({ key: 'pet', label: '战宠', countText: petBusy + '/' + petCap, hasIdle: petBusy < petCap });
  }
  if (bbCap > 0) {
    upgradeTabs.push({ key: 'builderBase', label: '夜世界', countText: bbBusy + '/' + bbCap, hasIdle: bbBusy < bbCap });
  }
  if (craftedParsed.activeTimers.length > 0) {
    upgradeTabs.push({ key: 'crafted', label: '工艺台', countText: String(craftedBusy), hasIdle: false });
  }

  // 组装合并且带进度条的待升级明细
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

  // 待升级明细分类 Tab（与上方「分类进度」双向联动）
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
    const workers = (c.key === 'lab' || c.key === 'pet') ? 1 : effectiveBuilders;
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

  // 快照时效与更新提醒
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

  // 藏品统计（0 额外图片）
  const collections = villageJsonAdapter.parseCollections(rawObj);

  return {
    tag: rawObj.tag || '未标明标签',
    th,
    detectedHomeBuilders: caps.homeBuilders,
    overallPct,
    builderDaysText: formatDays(builderTimeSec, effectiveBuilders),
    labDaysText: formatDays(labTimeSec, 1),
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

Page({
  data: {
    themeStyle: '',
    townHallIcon: '',
    activeAccount: null,
    accountName: '',
    isLinkedCn: false,
    isViewingOtherAccount: false,
    builderCount: 6,
    activeUpgradeTab: 'all',
    visibleUpgradeSlots: [],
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
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        if (this._rawExport) this._rebuildReport();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._restoreSaved();
  },

  onShow() {
    this._isPageVisible = true;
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

  // 自适应整秒对齐刷新：< 1小时对齐下一整秒边界（防跳秒/抖动）；>= 1小时按 30 秒低频检查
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
    const nowSec = Math.floor(Date.now() / 1000);
    let crossedZero = false;
    let stillBusy = false;
    const changedByKey = {};

    all.forEach(slot => {
      if (slot.status !== 'busy' || !slot.rawTimer) return;
      const elapsed = slot.exportTs > 1000000000 ? Math.max(0, nowSec - slot.exportTs) : 0;
      const remSec = Math.max(0, slot.rawTimer - elapsed);
      const nextRemText = formatLiveCountdown(remSec);
      const nextTimePct = calcUpgradeTimePct(remSec, slot.rawTimer, slot.stepTotalSec || 0, elapsed);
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

  // 严格按当前绑定账号读取各自独立的村庄 JSON，绝不跨账号串显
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
          // 国际服账号：仅读该国际服标签对应的独立缓存
          const key = getExportStorageKey(ctx.tag);
          let saved = key ? wx.getStorageSync(key) : null;
          // 兼容旧版单键：仅当旧版数据标签与当前国际服账号一致时自动迁入，否则绝不跨号读取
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
        // 当前账号尚未导入自己的 JSON：展示该账号专属空状态，绝不串显其他账号
        this._linkedCnTag = '';
        this._rawExport = null;
        this._allUnmaxed = [];
        this._allUpgradeSlots = [];
        this.setData({
          report: null,
          visibleUnmaxed: [],
          visibleUpgradeSlots: [],
          accountName: ctx.name,
          isLinkedCn: ctx.isCn,
          isViewingOtherAccount: false
        });
        return;
      }

      // 尚未绑定任何账号时，兼容读取上次匿名导入的数据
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
    this.setData({ report: null, visibleUnmaxed: [], visibleUpgradeSlots: [] });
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
      this.setData({ report: null, visibleUnmaxed: [], visibleUpgradeSlots: [] });
      return;
    }
    try {
      let useBuilders = this.data.builderCount;
      if (!this._manualBuilderOverride) {
        const caps = detectSlotCapacities(this._rawExport, 6);
        useBuilders = caps.homeBuilders >= 6 ? 6 : 5;
      }
      const report = parseVillageExport(this._rawExport, useBuilders);
      this._allUnmaxed = report.unmaxedItems;
      this._allUpgradeSlots = report.upgradeSlots;
      const { unmaxedItems, upgradeSlots, ...summaryReport } = report;

      const reportTag = villageJsonAdapter.normalizeTag(report.tag);
      if (this._linkedCnTag && report.overallPct > 0 && reportTag === villageJsonAdapter.normalizeTag(this._linkedCnTag)) {
        cnStore.updateProgressPct(this._linkedCnTag, report.overallPct);
      }
      // 同步轻量升级摘要到本地，供国际服/国服首页实时展示「即将完工」卡片与精准时间进度条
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

      // 若当前选中的升级 Tab 在新报告中不存在，重置回 all
      const validTab = (summaryReport.upgradeTabs || []).some(t => t.key === this.data.activeUpgradeTab);
      const nextUpgradeTab = validTab ? this.data.activeUpgradeTab : 'all';

      this.setData({
        builderCount: useBuilders,
        activeUpgradeTab: nextUpgradeTab,
        report: summaryReport,
        townHallIcon: getTownHallIcon(report.th),
        accountName: disp.name,
        isLinkedCn: disp.isCn,
        isViewingOtherAccount
      }, () => {
        this._filterUpgradeSlots();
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

  onUnmaxedIconError(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const item = this.data.visibleUnmaxed && this.data.visibleUnmaxed[idx];
    if (!item) return;
    const nextUrl = item.fallbackIconUrl && item.fallbackIconUrl !== item.iconUrl ? item.fallbackIconUrl : '';
    this.setData({ [`visibleUnmaxed[${idx}].iconUrl`]: nextUrl });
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
      const report = parseVillageExport(obj, this.data.builderCount);
      const normTag = villageJsonAdapter.normalizeTag(obj.tag);
      this._rawExport = obj;
      this._manualBuilderOverride = false;

      if (normTag && normTag !== '#DEMO19TH') {
        if (cnStore.isCnAccount(normTag)) {
          // 国服账号：同步至独立国服仓库
          this._linkedCnTag = normTag;
          cnStore.upsertFromJson(obj, { playerTag: normTag });
          if (report && report.overallPct > 0) {
            cnStore.updateProgressPct(normTag, report.overallPct);
          }
        } else {
          // 国际服 / 普通账号：按玩家标签独立持久化，绝不污染国服仓库或其他账号
          this._linkedCnTag = '';
          const storageKey = getExportStorageKey(normTag);
          try { wx.setStorageSync(storageKey, obj); } catch (e) {}
        }
      }

      this.setData({ activeCat: 'all', activeUpgradeTab: 'all', importError: '' }, () => this._rebuildReport());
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
