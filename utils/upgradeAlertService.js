'use strict';

/**
 * 跨账号升级完工聚合与提醒引擎（主包/分包通用）
 * - 扫描本机所有已导入村庄 JSON 的国际服 & 国服账号
 * - 汇总已完工、24h内即将完工、进行中升级与空闲工位
 * - 管理「已处理」标记（按 tag|exportTs|itemKey 自动随新导入 JSON 失效）
 * - 封装手机系统日历提醒（wx.addPhoneCalendar）与微信订阅消息（reminderService）
 */
const {
  DEFAULT_PLAYER,
  VILLAGE_EXPORT_PREFIX,
  VILLAGE_SUMMARY_PREFIX,
  UPGRADE_ALERTS_HANDLED,
  UPGRADE_CALENDAR_ADDED
} = require('./storageKeys');
const cnStore = require('./cnAccountStore');
const adapter = require('./villageJsonAdapter');
const upgradeBoostEngine = require('./upgradeBoostEngine');
const iconService = require('./cocIconService');
const { callApi } = require('./api');
const armyIdMap = require('../army-id-map.latest.js');

const LEGACY_EXPORT_KEY = 'coc_village_export_v1';
const KNOWN_GLOBAL_TAGS_KEY = 'coc_known_global_tags_v1';
const BOOST_PREFS_KEY = 'coc_progress_boost_prefs_v1';

function readUseHelpersPref() {
  if (typeof wx === 'undefined' || !wx.getStorageSync) return true;
  try {
    const saved = wx.getStorageSync(BOOST_PREFS_KEY);
    if (saved && typeof saved === 'object' && saved.useHelpers === false) return false;
  } catch (e) {}
  return true;
}

const HOME_EN_BY_ID = {
  1000000: 'Army Camp', 1000001: 'Town Hall', 1000002: 'Elixir Collector',
  1000003: 'Elixir Storage', 1000004: 'Gold Mine', 1000005: 'Gold Storage',
  1000006: 'Barracks', 1000007: 'Laboratory', 1000008: 'Cannon',
  1000009: 'Archer Tower', 1000010: 'Wall', 1000011: 'Wizard Tower',
  1000012: 'Air Defense', 1000013: 'Mortar', 1000014: 'Clan Castle',
  1000015: "Builder's Hut", 1000019: 'Hidden Tesla', 1000020: 'Spell Factory',
  1000021: 'X-Bow', 1000023: 'Dark Elixir Drill', 1000024: 'Dark Elixir Storage',
  1000026: 'Dark Barracks', 1000027: 'Inferno Tower', 1000028: 'Air Sweeper',
  1000029: 'Dark Spell Factory', 1000031: 'Eagle Artillery', 1000032: 'Bomb Tower',
  1000059: 'Workshop', 1000064: "B.O.B's Hut", 1000067: 'Scattershot',
  1000068: 'Pet House', 1000070: 'Blacksmith', 1000071: 'Hero Hall',
  1000072: 'Spell Tower', 1000077: 'Monolith', 1000079: 'Multi-Gear Tower',
  1000084: 'Multi-Archer Tower', 1000085: 'Ricochet Cannon', 1000086: 'Revenge Tower',
  1000089: 'Firespitter', 1000093: 'Helper Hut', 1000097: 'Crafting Station',
  1000102: 'Super Wizard Tower', 1000105: 'Guardian Shrine', 1000106: 'Squad Barracks',
  1000107: 'Spiky Tower', 1000108: 'Firecracker Tower',
  12000000: 'Bomb', 12000001: 'Spring Trap', 12000002: 'Giant Bomb',
  12000005: 'Air Bomb', 12000006: 'Seeking Air Mine', 12000008: 'Skeleton Trap',
  12000016: 'Tornado Trap', 12000020: 'Giga Bomb'
};

const HERO_EN_BY_ID = {
  28000000: 'Barbarian King',
  28000001: 'Archer Queen',
  28000002: 'Grand Warden',
  28000004: 'Royal Champion',
  28000006: 'Minion Prince',
  28000007: 'Dragon Duke'
};

const GUARDIAN_EN_BY_SHORT = {
  0: 'Longshot',
  1: 'Smasher',
  8: 'Logger'
};

const CRAFTED_ICON_LOCAL = {};

const FULL_UNIT_EN = {};
['troops', 'sieges', 'squads', 'spells', 'pets'].forEach(bucket => {
  const dict = armyIdMap[bucket] || {};
  Object.keys(dict).forEach(k => {
    const it = dict[k];
    if (it && it.fullId && it.name) FULL_UNIT_EN[Number(it.fullId)] = { name: it.name, bucket };
  });
});

function readMap(key) {
  try {
    const v = wx.getStorageSync(key);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) {
    return {};
  }
}

function writeMap(key, map) {
  try {
    wx.setStorageSync(key, map || {});
  } catch (e) {}
}

function makeAlertUid(tag, exportTs, itemKey) {
  return adapter.normalizeTag(tag) + '|' + String(exportTs || 0) + '|' + String(itemKey || '');
}

function readHandledMap() {
  return readMap(UPGRADE_ALERTS_HANDLED);
}

function readCalendarMap() {
  return readMap(UPGRADE_CALENDAR_ADDED);
}

function formatDoneAgo(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 120) return '刚刚完工';
  if (s < 3600) return Math.floor(s / 60) + '分钟前完工';
  if (s < 86400) return Math.floor(s / 3600) + '小时前完工';
  return Math.floor(s / 86400) + '天前完工';
}

function formatFinishClock(ms) {
  const dt = new Date(Number(ms) || Date.now());
  const now = new Date();
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const sameDay = dt.getFullYear() === now.getFullYear() && dt.getMonth() === now.getMonth() && dt.getDate() === now.getDate();
  if (sameDay) return '今日 ' + hh + ':' + mm;
  const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const isTmr = dt.getFullYear() === tmr.getFullYear() && dt.getMonth() === tmr.getMonth() && dt.getDate() === tmr.getDate();
  if (isTmr) return '明日 ' + hh + ':' + mm;
  return (dt.getMonth() + 1) + '/' + dt.getDate() + ' ' + hh + ':' + mm;
}

function resolveItemIcon(secKey, id, nextLv) {
  if (secKey === 'buildings' || secKey === 'traps') {
    const en = HOME_EN_BY_ID[id];
    if (!en) return '';
    return iconService.getBuildingLevelIcon(en, nextLv) || iconService.getIconByType('village', en) || '';
  }
  if (secKey === 'heroes') {
    const en = HERO_EN_BY_ID[id];
    return en ? (iconService.getHeroIcon(en) || '') : '';
  }
  if (secKey === 'guardians') {
    const en = GUARDIAN_EN_BY_SHORT[id % 1000000];
    return en ? (iconService.getIconByType('guardians', en) || '') : '';
  }
  if (secKey === 'units' || secKey === 'siege_machines' || secKey === 'spells' || secKey === 'pets') {
    const info = FULL_UNIT_EN[id];
    if (!info) return '';
    if (info.bucket === 'spells') return iconService.getSpellIcon(info.name) || '';
    if (info.bucket === 'pets') return iconService.getPetIcon(info.name) || '';
    if (info.bucket === 'sieges') return iconService.getSiegeIcon(info.name) || '';
    if (info.bucket === 'squads') return iconService.getIconByType('squads', info.name) || '';
    return iconService.getTroopIcon(info.name) || '';
  }
  if (secKey === 'heroes2') {
    return iconService.getIconByType('building', id === 28000005 ? 'battle-copter' : 'warmachine') || '';
  }
  if (secKey === 'buildings2' || secKey === 'traps2') {
    return (iconService.getBuilderBaseLevelIcon && iconService.getBuilderBaseLevelIcon(id, nextLv))
      || iconService.getIconByType('building', 'bh10')
      || '';
  }
  if (secKey === 'units2') {
    return iconService.getIconByType('building', 'pekka2') || '';
  }
  return '';
}

function detectAccountCaps(rawObj) {
  let builders = 0;
  let hasBob = false;
  let hasLab = false;
  let hasPet = false;
  let bbBuilders = 0;
  let hasBbLab = false;

  (rawObj.buildings || []).forEach(b => {
    if (!b) return;
    const id = Number(b.data);
    const cnt = Math.max(1, Number(b.cnt || 1));
    if (id === 1000015) builders += cnt;
    else if (id === 1000064) hasBob = true;
    else if (id === 1000007) hasLab = true;
    else if (id === 1000068) hasPet = true;
  });
  (rawObj.buildings2 || []).forEach(b => {
    if (!b) return;
    const id = Number(b.data);
    if (id === 1000034 || id === 1000080) bbBuilders += Math.max(1, Number(b.cnt || 1));
    else if (id === 1000046) hasBbLab = true;
  });

  return {
    homeBuilders: Math.min(6, Math.max(5, builders + (hasBob ? 1 : 0))),
    hasLab: hasLab || (Array.isArray(rawObj.units) && rawObj.units.length > 0),
    hasPet: hasPet || (Array.isArray(rawObj.pets) && rawObj.pets.length > 0),
    bbBuilders: Math.min(2, bbBuilders),
    hasBbLab
  };
}

function loadStepTotalLookup(normTag) {
  const clean = normTag.replace(/^#/, '');
  const map = {};
  try {
    const summary = wx.getStorageSync(VILLAGE_SUMMARY_PREFIX + clean);
    if (summary && Array.isArray(summary.timers)) {
      summary.timers.forEach(t => {
        if (t && t.name && t.stepTotalSec > 0) {
          map[t.name + '|' + t.fromLv] = Number(t.stepTotalSec);
        }
      });
    }
  } catch (e) {}
  return map;
}

function extractAccountUpgrades(accountInfo, rawObj, nowMs, handledMap, calendarMap) {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const nowSec = Math.floor(nowMs / 1000);
  const exportTs = Number(rawObj.timestamp || 0);
  const elapsedSec = exportTs > 1000000000 ? Math.max(0, nowSec - exportTs) : 0;

  let th = 0;
  (rawObj.buildings || []).forEach(b => {
    if (b && Number(b.data) === 1000001) th = Math.max(th, Number(b.lvl || b.level || 0));
  });
  if (!th) th = Number(accountInfo.townHallLevel || 19);

  const stepLookup = loadStepTotalLookup(accountInfo.tag);
  const speedHelpers = upgradeBoostEngine.extractSpeedHelpers(rawObj);
  const calibrations = upgradeBoostEngine.getAccountCalibrations(accountInfo.tag, exportTs);
  const useHelpers = readUseHelpersPref();
  const items = [];
  let builderBusy = 0;
  let labBusy = 0;
  let petBusy = 0;

  const secDefs = [
    { key: 'buildings', track: 'builder', trackLabel: '建筑工人', badge: '建' },
    { key: 'traps', track: 'builder', trackLabel: '陷阱·工人', badge: '陷' },
    { key: 'heroes', track: 'builder', trackLabel: '英雄·工人', badge: '英' },
    { key: 'guardians', track: 'builder', trackLabel: '守卫·工人', badge: '守' },
    { key: 'units', track: 'lab', trackLabel: '实验室', badge: '研' },
    { key: 'siege_machines', track: 'lab', trackLabel: '攻城·实验室', badge: '研' },
    { key: 'spells', track: 'lab', trackLabel: '法术·实验室', badge: '研' },
    { key: 'pets', track: 'pet', trackLabel: '战宠小屋', badge: '宠' },
    { key: 'buildings2', track: 'builderBase', trackLabel: '夜世界建筑', badge: '夜' },
    { key: 'traps2', track: 'builderBase', trackLabel: '夜世界陷阱', badge: '夜' },
    { key: 'heroes2', track: 'builderBase', trackLabel: '夜世界英雄', badge: '夜' },
    { key: 'units2', track: 'builderBase', trackLabel: '星空实验室', badge: '夜' }
  ];

  secDefs.forEach(sec => {
    const arr = Array.isArray(rawObj[sec.key]) ? rawObj[sec.key] : [];
    arr.forEach((entry, idx) => {
      if (!entry || !entry.timer || Number(entry.timer) <= 0) return;
      const id = Number(entry.data);
      if (sec.key === 'buildings' && id === 1000097) return;
      const curLv = Number(entry.lvl != null ? entry.lvl : (entry.level || 0));
      const rawTimer = Math.max(1, Number(entry.timer));
      const itemKey = sec.key + '_' + id + '_' + idx;
      const timing = upgradeBoostEngine.computeSlotTiming({
        rawTimer,
        exportTs,
        nowMs,
        track: sec.track,
        jsonRecurrent: !!entry.helper_recurrent,
        speedHelpers,
        useHelpers,
        calibration: calibrations[itemKey]
      });
      const finishAtMs = timing.finishAtMs;
      const remSec = timing.remSec;
      const done = timing.done;
      const uid = makeAlertUid(accountInfo.tag, exportTs, itemKey);
      const handled = !!handledMap[uid];

      if (!done) {
        if (sec.track === 'builder') builderBusy += 1;
        else if (sec.track === 'lab') labBusy += 1;
        else if (sec.track === 'pet') petBusy += 1;
      }

      const name = adapter.resolveNameForId(id, sec.key);
      const stepTotalSec = stepLookup[name + '|' + curLv] || 0;
      let timePct = 100;
      if (!done) {
        if (stepTotalSec > 0) {
          const denom = Math.max(stepTotalSec, timing.effectiveTotalWallSec);
          timePct = Math.min(99, Math.max(2, Math.round(((denom - remSec) / denom) * 100)));
        } else {
          timePct = Math.min(99, Math.max(5, Math.round(((timing.effectiveTotalWallSec - remSec) / Math.max(1, timing.effectiveTotalWallSec)) * 100)));
        }
      }

      const doneAgoSec = done ? Math.max(0, Math.floor((nowMs - finishAtMs) / 1000)) : 0;
      items.push({
        uid,
        itemKey,
        tag: accountInfo.tag,
        accountName: accountInfo.name,
        region: accountInfo.region,
        regionLabel: accountInfo.regionLabel,
        isCn: accountInfo.isCn,
        exportTs,
        track: sec.track,
        trackLabel: sec.trackLabel,
        iconBadge: sec.badge,
        name,
        fromLv: curLv,
        toLv: curLv + 1,
        lvBadge: 'Lv.' + curLv + '→' + (curLv + 1),
        helperTag: timing.helperTag,
        iconUrl: resolveItemIcon(sec.key, id, curLv + 1),
        rawTimer,
        effectiveTotalWallSec: timing.effectiveTotalWallSec,
        stepTotalSec,
        finishAtMs,
        finishClockText: formatFinishClock(finishAtMs),
        remSec,
        remText: done ? '已完工' : adapter.formatPreciseCountdown(remSec, '已完工'),
        doneAgoText: done ? formatDoneAgo(doneAgoSec) : '',
        timePct,
        done,
        soon: !done && remSec <= 86400,
        handled,
        calendarAdded: !!calendarMap[uid]
      });
    });
  });

  // 精制台限时防御正在升级项
  const crafted = adapter.parseCraftedDefenses(rawObj.buildings, elapsedSec);
  (crafted.activeTimers || []).forEach(t => {
    const rawTimer = Math.max(1, Number(t.remSec || 0) + elapsedSec);
    const finishAtMs = exportTs > 1000000000
      ? (exportTs + rawTimer) * 1000
      : (nowMs + Number(t.remSec || 0) * 1000);
    const remSec = Math.max(0, Math.floor((finishAtMs - nowMs) / 1000));
    const done = remSec === 0;
    const itemKey = String(t.key || ('crafted_' + t.name));
    const uid = makeAlertUid(accountInfo.tag, exportTs, itemKey);
    const doneAgoSec = done ? Math.max(0, Math.floor((nowMs - finishAtMs) / 1000)) : 0;
    items.push({
      uid,
      itemKey,
      tag: accountInfo.tag,
      accountName: accountInfo.name,
      region: accountInfo.region,
      regionLabel: accountInfo.regionLabel,
      isCn: accountInfo.isCn,
      exportTs,
      track: 'crafted',
      trackLabel: '精制台',
      iconBadge: '精',
      name: t.name,
      fromLv: t.fromLv,
      toLv: t.toLv,
      lvBadge: 'Lv.' + t.fromLv + '→' + t.toLv,
      iconUrl: CRAFTED_ICON_LOCAL[t.enType] || iconService.getIconByType('village', 'Crafting Station') || '',
      rawTimer,
      stepTotalSec: 0,
      finishAtMs,
      finishClockText: formatFinishClock(finishAtMs),
      remSec,
      remText: done ? '已完工' : adapter.formatPreciseCountdown(remSec, '已完工'),
      doneAgoText: done ? formatDoneAgo(doneAgoSec) : '',
      timePct: done ? 100 : Math.min(99, Math.max(5, Math.round((elapsedSec / rawTimer) * 100))),
      done,
      soon: !done && remSec <= 86400,
      handled: !!handledMap[uid],
      calendarAdded: !!calendarMap[uid]
    });
  });

  items.sort((a, b) => a.finishAtMs - b.finishAtMs);

  const caps = detectAccountCaps(rawObj);
  const idleBuilders = Math.max(0, caps.homeBuilders - builderBusy);
  const idleLab = caps.hasLab && labBusy === 0 ? 1 : 0;
  const idlePet = caps.hasPet && petBusy === 0 ? 1 : 0;
  const idleHints = [];
  if (idleBuilders > 0) idleHints.push(idleBuilders + '工人空闲');
  if (idleLab > 0) idleHints.push('实验室空闲');
  if (idlePet > 0) idleHints.push('战宠空闲');

  const doneItems = items.filter(x => x.done && !x.handled);
  const activeItems = items.filter(x => !x.done);
  const soonItems = activeItems.filter(x => x.soon);

  return {
    tag: accountInfo.tag,
    name: accountInfo.name,
    region: accountInfo.region,
    regionLabel: accountInfo.regionLabel,
    isCn: accountInfo.isCn,
    th,
    thIconUrl: iconService.getTownHallIcon(th) || '',
    exportTs,
    syncTimeText: exportTs > 1000000000 ? adapter.formatRelativeTime(exportTs * 1000) : '',
    idleBuilders,
    idleHintsText: idleHints.join(' · '),
    doneCount: doneItems.length,
    activeCount: activeItems.length,
    soonCount: soonItems.length,
    doneItems,
    activeItems,
    allItems: items
  };
}

function collectAllTrackedAccounts() {
  const map = {};
  const knownGlobal = readMap(KNOWN_GLOBAL_TAGS_KEY);
  let defPlayer = null;
  try { defPlayer = wx.getStorageSync(DEFAULT_PLAYER) || null; } catch (e) {}
  const defTag = defPlayer ? adapter.normalizeTag(defPlayer.playerTag || defPlayer.tag) : '';
  const defName = defPlayer ? (defPlayer.playerName || defPlayer.name || '') : '';

  // 1. 所有国服账号
  (cnStore.listAccounts() || []).forEach(acc => {
    const tag = adapter.normalizeTag(acc.playerTag);
    if (!tag) return;
    const raw = cnStore.getRawJson(tag);
    if (!raw) return;
    map[tag] = {
      info: {
        tag,
        name: acc.playerName || tag,
        region: 'cn',
        regionLabel: '国服',
        isCn: true,
        townHallLevel: acc.townHallLevel || 0
      },
      raw
    };
  });

  // 2. 所有本地保存过 JSON 的国际服账号（coc_village_export_v2_*）
  try {
    const info = wx.getStorageInfoSync();
    const keys = (info && Array.isArray(info.keys)) ? info.keys : [];
    keys.forEach(k => {
      if (typeof k !== 'string' || k.indexOf(VILLAGE_EXPORT_PREFIX) !== 0) return;
      const raw = wx.getStorageSync(k);
      if (!raw || typeof raw !== 'object') return;
      const tagFromKey = '#' + k.slice(VILLAGE_EXPORT_PREFIX.length);
      const tag = adapter.normalizeTag(raw.tag || tagFromKey);
      if (!tag || map[tag]) return;
      const name = (tag === defTag && defName) || knownGlobal[tag] || tag;
      map[tag] = {
        info: {
          tag,
          name,
          region: 'global',
          regionLabel: '国际服',
          isCn: false,
          townHallLevel: 0
        },
        raw
      };
    });
  } catch (e) {}

  // 3. 兼容老版本单槽位 JSON（仅当未被以上覆盖）
  try {
    const legacy = wx.getStorageSync(LEGACY_EXPORT_KEY);
    if (legacy && typeof legacy === 'object') {
      const tag = adapter.normalizeTag(legacy.tag || defTag);
      if (tag && !map[tag]) {
        const isCn = cnStore.isCnAccount(tag);
        const name = (tag === defTag && defName) || knownGlobal[tag] || tag;
        map[tag] = {
          info: {
            tag,
            name,
            region: isCn ? 'cn' : 'global',
            regionLabel: isCn ? '国服' : '国际服',
            isCn,
            townHallLevel: 0
          },
          raw: legacy
        };
      }
    }
  } catch (e) {}

  return Object.values(map);
}

function scanAllAccountAlerts(nowMs) {
  const ts = Number(nowMs || Date.now());
  const handledMap = readHandledMap();
  const calendarMap = readCalendarMap();
  const tracked = collectAllTrackedAccounts();

  const accounts = [];
  let finishedCount = 0;
  let finishedAccountCount = 0;
  let activeCount = 0;
  let soonCount = 0;

  tracked.forEach(entry => {
    const parsed = extractAccountUpgrades(entry.info, entry.raw, ts, handledMap, calendarMap);
    if (!parsed) return;
    accounts.push(parsed);
    finishedCount += parsed.doneCount;
    if (parsed.doneCount > 0) finishedAccountCount += 1;
    activeCount += parsed.activeCount;
    soonCount += parsed.soonCount;
  });

  // 有已完工项的账号排最前，其次按最近完工时间排序
  accounts.sort((a, b) => {
    if ((b.doneCount > 0) !== (a.doneCount > 0)) return b.doneCount - a.doneCount;
    const aNext = a.activeItems[0] ? a.activeItems[0].finishAtMs : Infinity;
    const bNext = b.activeItems[0] ? b.activeItems[0].finishAtMs : Infinity;
    return aNext - bNext;
  });

  return {
    scannedAt: ts,
    trackedAccountCount: accounts.length,
    finishedCount,
    finishedAccountCount,
    activeCount,
    soonCount,
    accounts
  };
}

function getHomeAlertSummary(nowMs) {
  const snap = scanAllAccountAlerts(nowMs);
  if (snap.finishedCount <= 0) {
    return {
      hasFinished: false,
      finishedCount: 0,
      finishedAccountCount: 0,
      soonCount: snap.soonCount,
      trackedAccountCount: snap.trackedAccountCount,
      headline: '',
      subline: ''
    };
  }
  const doneAccounts = snap.accounts.filter(a => a.doneCount > 0);
  const headline = snap.finishedAccountCount > 1
    ? (snap.finishedAccountCount + ' 个账号共 ' + snap.finishedCount + ' 项升级已完工')
    : (doneAccounts[0].name + ' 有 ' + snap.finishedCount + ' 项升级已完工');

  const parts = doneAccounts.slice(0, 2).map(a => {
    const first = a.doneItems[0];
    if (!first) return a.name;
    return a.doneCount > 1
      ? (a.name + '·' + first.name + '等' + a.doneCount + '项')
      : (a.name + '·' + first.name + ' ' + first.lvBadge);
  });
  if (doneAccounts.length > 2) parts.push('等');

  return {
    hasFinished: true,
    finishedCount: snap.finishedCount,
    finishedAccountCount: snap.finishedAccountCount,
    soonCount: snap.soonCount,
    trackedAccountCount: snap.trackedAccountCount,
    headline,
    subline: parts.join(' / ')
  };
}

function markItemHandled(item) {
  if (!item || !item.uid) return;
  const map = readHandledMap();
  map[item.uid] = Date.now();
  writeMap(UPGRADE_ALERTS_HANDLED, map);
  callApi('reminderService', {
    action: 'dismissReminder',
    playerTag: item.tag,
    itemKey: item.itemKey
  }).catch(() => {});
}

function markAccountDoneHandled(account) {
  if (!account || !Array.isArray(account.doneItems)) return;
  const map = readHandledMap();
  const ts = Date.now();
  account.doneItems.forEach(it => {
    if (it && it.uid) map[it.uid] = ts;
  });
  writeMap(UPGRADE_ALERTS_HANDLED, map);
  callApi('reminderService', {
    action: 'dismissReminder',
    playerTag: account.tag
  }).catch(() => {});
}

function clearHandledForTag(tag) {
  const norm = adapter.normalizeTag(tag);
  if (!norm) return;
  const prefix = norm + '|';
  const map = readHandledMap();
  let changed = false;
  Object.keys(map).forEach(k => {
    if (k.indexOf(prefix) === 0) {
      delete map[k];
      changed = true;
    }
  });
  if (changed) writeMap(UPGRADE_ALERTS_HANDLED, map);
}

function addUpgradeToCalendar(item) {
  return new Promise((resolve, reject) => {
    if (!item || !item.finishAtMs || item.finishAtMs <= Date.now()) {
      reject(new Error('该升级已完工，无需添加日历提醒'));
      return;
    }
    if (typeof wx === 'undefined' || typeof wx.addPhoneCalendar !== 'function') {
      reject(new Error('当前微信版本暂不支持写入手机日历'));
      return;
    }
    const startTime = Math.floor(item.finishAtMs / 1000);
    wx.addPhoneCalendar({
      title: '【COC完工】' + (item.accountName || item.tag) + ' · ' + item.name + ' ' + item.lvBadge,
      startTime,
      endTime: startTime + 300,
      description: '来自 frost助手（' + (item.regionLabel || '') + ' ' + item.tag + ' · ' + (item.trackLabel || '升级') + '）',
      alarm: true,
      alarmOffset: 300,
      success: () => {
        if (item.uid) {
          const map = readCalendarMap();
          map[item.uid] = Date.now();
          writeMap(UPGRADE_CALENDAR_ADDED, map);
        }
        resolve({ ok: true });
      },
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (/cancel/i.test(msg)) {
          resolve({ ok: false, cancelled: true });
        } else if (/auth|deny|permission/i.test(msg)) {
          resolve({ ok: false, authDenied: true });
        } else {
          reject(new Error('写入手机日历失败，请重试'));
        }
      }
    });
  });
}

// ===== 微信服务通知云端同步与订阅 =====

let _pushConfigCache = { ts: 0, data: null };

async function fetchPushConfig(forceRefresh) {
  if (!forceRefresh && _pushConfigCache.data && (Date.now() - _pushConfigCache.ts) < 60000) {
    return _pushConfigCache.data;
  }
  try {
    const res = await callApi('reminderService', { action: 'getConfig' });
    const r = res && res.result;
    if (r && r.ok && r.data) {
      _pushConfigCache = { ts: Date.now(), data: r.data };
      return r.data;
    }
  } catch (e) {}
  return { configured: false, templateId: '', remainingQuota: 0, pushEnabled: false };
}

function syncAccountUpgradesToCloud(tag, accountName, region, rawObj) {
  const norm = adapter.normalizeTag(tag);
  if (!norm || !rawObj || typeof rawObj !== 'object') return Promise.resolve({ ok: false });
  const nowMs = Date.now();
  const parsed = extractAccountUpgrades({
    tag: norm,
    name: accountName || norm,
    region: region === 'cn' ? 'cn' : 'global',
    regionLabel: region === 'cn' ? '国服' : '国际服',
    isCn: region === 'cn'
  }, rawObj, nowMs, {}, {});
  const pendingItems = parsed
    ? parsed.activeItems.slice(0, 24).map(it => ({
      itemKey: it.itemKey,
      itemName: it.name,
      fromLv: it.fromLv,
      toLv: it.toLv,
      trackLabel: it.trackLabel,
      finishAtMs: it.finishAtMs
    }))
    : [];
  return callApi('reminderService', {
    action: 'syncUpgrades',
    playerTag: norm,
    playerName: accountName || norm,
    region: region === 'cn' ? 'cn' : 'global',
    exportTs: Number(rawObj.timestamp || 0),
    items: pendingItems
  }).then(res => (res && res.result) || { ok: false }).catch(() => ({ ok: false }));
}

async function syncAllAccountsToCloud() {
  const tracked = collectAllTrackedAccounts();
  let totalSynced = 0;
  for (let i = 0; i < tracked.length; i++) {
    const t = tracked[i];
    const r = await syncAccountUpgradesToCloud(t.info.tag, t.info.name, t.info.region, t.raw);
    if (r && r.ok) totalSynced += Number(r.syncedCount || 0);
  }
  return { ok: true, accounts: tracked.length, totalSynced };
}

function requestWeChatSubscribe(templateId) {
  return new Promise((resolve, reject) => {
    if (!templateId) {
      reject(new Error('服务端暂未配置微信订阅消息模板'));
      return;
    }
    if (typeof wx === 'undefined' || typeof wx.requestSubscribeMessage !== 'function') {
      reject(new Error('当前微信版本不支持订阅消息'));
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: [templateId],
      success: async (res) => {
        const status = res && res[templateId];
        if (status === 'accept') {
          try {
            const rec = await callApi('reminderService', { action: 'recordSubscription', templateId, delta: 1 });
            await syncAllAccountsToCloud();
            _pushConfigCache = { ts: 0, data: null };
            const rr = rec && rec.result;
            resolve({
              accepted: true,
              remainingQuota: rr && rr.remainingQuota != null ? rr.remainingQuota : 1
            });
          } catch (e) {
            resolve({ accepted: true, remainingQuota: 1 });
          }
        } else if (status === 'reject') {
          resolve({ accepted: false, rejected: true });
        } else {
          resolve({ accepted: false, status: status || 'unknown' });
        }
      },
      fail: (err) => {
        reject(new Error((err && err.errMsg) || '拉起订阅授权失败'));
      }
    });
  });
}

async function toggleWeChatPush(enabled) {
  const res = await callApi('reminderService', { action: 'togglePush', enabled: !!enabled });
  _pushConfigCache = { ts: 0, data: null };
  return (res && res.result) || { ok: false };
}

module.exports = {
  scanAllAccountAlerts,
  getHomeAlertSummary,
  markItemHandled,
  markAccountDoneHandled,
  clearHandledForTag,
  addUpgradeToCalendar,
  fetchPushConfig,
  syncAccountUpgradesToCloud,
  syncAllAccountsToCloud,
  requestWeChatSubscribe,
  toggleWeChatPush,
  formatDoneAgo,
  formatFinishClock
};
