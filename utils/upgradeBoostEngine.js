'use strict';

/**
 * 村落助手与药水加速统一计时引擎（主包/分包通用）
 *
 * 1. 自动精准推算（helper_recurrent）：
 *    按游戏真实 23 小时周期分段加速模型（工作 1h 按 (1+L)x 速，冷却 22h 按 1x 速），
 *    结合 JSON 中的 helpers[].lvl 与 helpers[].helper_cooldown，算出真实剩余时间与真实完工时间戳。
 * 2. 手动临时加速校正（按 tag + exportTs 隔离持久化）：
 *    支持记录单次学徒/实验助手加速、工人药水(-9h)/研究药水(-23h)、手动挂载/取消常驻助手；
 *    重新导入新 JSON（exportTs 变化）时旧校正自动失效，绝不重复扣减。
 */

const { UPGRADE_BOOST_CALIBRATIONS } = require('./storageKeys');

const WORK_SEC = 3600;       // 每次助手工作 1 小时
const REST_SEC = 79200;      // 每次助手冷却 22 小时
const CYCLE_SEC = 82800;     // 总周期 23 小时
const BUILDER_POTION_SAVE_SEC = 9 * 3600;  // 工人药水：1小时10倍速，净省9小时
const RESEARCH_POTION_SAVE_SEC = 23 * 3600; // 研究药水：1小时24倍速，净省23小时

function normalizeTag(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.startsWith('#') ? s : ('#' + s);
}

function readAllCalibrations() {
  if (typeof wx === 'undefined' || !wx.getStorageSync) return {};
  try {
    const v = wx.getStorageSync(UPGRADE_BOOST_CALIBRATIONS);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch (e) {
    return {};
  }
}

function writeAllCalibrations(map) {
  if (typeof wx === 'undefined' || !wx.setStorageSync) return;
  try {
    wx.setStorageSync(UPGRADE_BOOST_CALIBRATIONS, map || {});
  } catch (e) {}
}

/**
 * 读取某账号当前这份 JSON（匹配 exportTs）的有效手动校正表；
 * 若已重新导入新 JSON（exportTs 不同），自动返回空表。
 */
function getAccountCalibrations(tag, exportTs) {
  const norm = normalizeTag(tag);
  if (!norm) return {};
  const all = readAllCalibrations();
  const rec = all[norm];
  if (!rec || typeof rec !== 'object') return {};
  const ts = Number(exportTs || 0);
  if (Number(rec.exportTs || 0) !== ts) return {};
  return (rec.items && typeof rec.items === 'object') ? rec.items : {};
}

function saveAccountCalibrations(tag, exportTs, items) {
  const norm = normalizeTag(tag);
  if (!norm) return;
  const all = readAllCalibrations();
  const cleanItems = {};
  Object.keys(items || {}).forEach((k) => {
    const it = items[k];
    if (!it || typeof it !== 'object') return;
    const savedSec = Math.max(0, Math.round(Number(it.savedSec || 0)));
    const rec = it.recurrentOverride === true ? true : (it.recurrentOverride === false ? false : null);
    if (savedSec > 0 || rec !== null) {
      cleanItems[k] = {
        savedSec,
        recurrentOverride: rec,
        updatedAt: Number(it.updatedAt || Date.now())
      };
    }
  });
  if (Object.keys(cleanItems).length === 0) {
    delete all[norm];
  } else {
    all[norm] = { exportTs: Number(exportTs || 0), items: cleanItems };
  }
  writeAllCalibrations(all);
}

function addOneOffBoost(tag, exportTs, itemKey, deltaSec) {
  const add = Math.max(0, Math.round(Number(deltaSec || 0)));
  if (!itemKey || add <= 0) return;
  const items = Object.assign({}, getAccountCalibrations(tag, exportTs));
  const cur = items[itemKey] || { savedSec: 0, recurrentOverride: null };
  items[itemKey] = {
    savedSec: Math.max(0, Number(cur.savedSec || 0)) + add,
    recurrentOverride: cur.recurrentOverride !== undefined ? cur.recurrentOverride : null,
    updatedAt: Date.now()
  };
  saveAccountCalibrations(tag, exportTs, items);
}

function addBatchBoost(tag, exportTs, itemKeys, deltaSec) {
  const add = Math.max(0, Math.round(Number(deltaSec || 0)));
  if (!Array.isArray(itemKeys) || !itemKeys.length || add <= 0) return;
  const items = Object.assign({}, getAccountCalibrations(tag, exportTs));
  const ts = Date.now();
  itemKeys.forEach((k) => {
    if (!k) return;
    const cur = items[k] || { savedSec: 0, recurrentOverride: null };
    items[k] = {
      savedSec: Math.max(0, Number(cur.savedSec || 0)) + add,
      recurrentOverride: cur.recurrentOverride !== undefined ? cur.recurrentOverride : null,
      updatedAt: ts
    };
  });
  saveAccountCalibrations(tag, exportTs, items);
}

/**
 * 手动覆盖某工位的助手常驻状态：
 * - enable === true：把该工位设为常驻，同时自动取消同轨道其他工位的常驻（避免一个学徒同时挂两个建筑）
 * - enable === false：强制关闭该工位常驻
 * - enable === null：恢复跟随 JSON 默认值
 */
function setRecurrentOverride(tag, exportTs, itemKey, enable, siblingKeys) {
  if (!itemKey) return;
  const items = Object.assign({}, getAccountCalibrations(tag, exportTs));
  const ts = Date.now();
  if (enable === true && Array.isArray(siblingKeys)) {
    siblingKeys.forEach((sk) => {
      if (!sk || sk === itemKey) return;
      const sib = items[sk];
      if (sib && sib.recurrentOverride === true) {
        items[sk] = { ...sib, recurrentOverride: false, updatedAt: ts };
      } else {
        // 若兄弟工位原本在 JSON 里有 helper_recurrent，也置为 false 防止重复加速
        items[sk] = { savedSec: Number((sib && sib.savedSec) || 0), recurrentOverride: false, updatedAt: ts };
      }
    });
  }
  const cur = items[itemKey] || { savedSec: 0, recurrentOverride: null };
  items[itemKey] = {
    savedSec: Math.max(0, Number(cur.savedSec || 0)),
    recurrentOverride: enable === true ? true : (enable === false ? false : null),
    updatedAt: ts
  };
  saveAccountCalibrations(tag, exportTs, items);
}

function resetItemCalibration(tag, exportTs, itemKey) {
  if (!itemKey) return;
  const items = Object.assign({}, getAccountCalibrations(tag, exportTs));
  delete items[itemKey];
  saveAccountCalibrations(tag, exportTs, items);
}

function clearAccountCalibrations(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return;
  const all = readAllCalibrations();
  if (all[norm]) {
    delete all[norm];
    writeAllCalibrations(all);
  }
}

/**
 * 从原始村庄 JSON 提取两位加速助手（建筑工人学徒 / 实验助手）的等级与冷却秒数。
 * 兼容国际服 9300000x 与国服 12400000x。
 */
function extractSpeedHelpers(rawObj) {
  const out = {
    apprenticeLv: 0,
    apprenticeCooldown: 0,
    labAssistantLv: 0,
    labAssistantCooldown: 0
  };
  const arr = (rawObj && Array.isArray(rawObj.helpers)) ? rawObj.helpers : [];
  for (let i = 0; i < arr.length; i++) {
    const h = arr[i];
    if (!h || typeof h !== 'object') continue;
    const sid = Number(h.data || 0) % 1000000;
    const lvl = Math.max(0, Math.round(Number(h.lvl != null ? h.lvl : (h.level || 0))));
    const cd = Math.max(0, Math.min(CYCLE_SEC, Math.round(Number(h.helper_cooldown || h.cooldown || 0))));
    if (sid === 0) {
      out.apprenticeLv = lvl;
      out.apprenticeCooldown = cd;
    } else if (sid === 1) {
      out.labAssistantLv = lvl;
      out.labAssistantCooldown = cd;
    }
  }
  return out;
}

/**
 * 精确 23 小时周期分段加速模型：
 * 给定初始剩余游戏工期 baseTimerSec（秒）、助手等级 L（1..12）与导出时刻助手冷却 cd（0..82800），
 * 计算真实世界需要经过多少秒（totalWallSec）才能把这份工期全部跑完。
 */
function calcWallSecondsWithRecurrentHelper(baseTimerSec, helperLevel, helperCooldownSec) {
  let rem = Math.max(0, Math.round(Number(baseTimerSec || 0)));
  const L = Math.max(0, Math.round(Number(helperLevel || 0)));
  if (rem === 0 || L === 0) return rem;

  const speed = 1 + L;
  const cd = Math.max(0, Math.min(CYCLE_SEC, Math.round(Number(helperCooldownSec || 0))));
  let wall = 0;

  // 1) 初始不完整周期（导出时刻助手可能正在工作，或正在冷却）
  if (cd > REST_SEC) {
    // 正在工作阶段，剩余工作秒数 w0 = cd - REST_SEC
    const w0 = cd - REST_SEC;
    const maxBurnWork = w0 * speed;
    if (rem <= maxBurnWork) {
      return Math.ceil(rem / speed);
    }
    rem -= maxBurnWork;
    wall += w0;
    // 紧接着 22h 冷却
    if (rem <= REST_SEC) {
      return wall + rem;
    }
    rem -= REST_SEC;
    wall += REST_SEC;
  } else if (cd > 0) {
    // 正在冷却阶段，需等 cd 秒后进入工作
    if (rem <= cd) {
      return rem;
    }
    rem -= cd;
    wall += cd;
  }

  // 2) 完整 23h 重复周期（每周期消耗 (23 + L) 小时工期，耗时 23 小时真实时间）
  const cycleBurn = speed * WORK_SEC + REST_SEC;
  const fullCycles = Math.floor(rem / cycleBurn);
  if (fullCycles > 0) {
    wall += fullCycles * CYCLE_SEC;
    rem -= fullCycles * cycleBurn;
  }
  if (rem === 0) return wall;

  // 3) 最后一个尾周期：先 1h 工作，再 22h 冷却
  const workBurn = speed * WORK_SEC;
  if (rem <= workBurn) {
    wall += Math.ceil(rem / speed);
  } else {
    wall += WORK_SEC + (rem - workBurn);
  }
  return wall;
}

/**
 * 判断在距离 exportTs 经过 elapsedWallSec 秒的此刻，常驻助手是否正处于 1 小时加速工作窗口内。
 */
function isHelperBoostingAt(elapsedWallSec, helperCooldownSec) {
  const t = Math.max(0, Math.floor(Number(elapsedWallSec || 0)));
  const cd = Math.max(0, Math.min(CYCLE_SEC, Math.round(Number(helperCooldownSec || 0))));
  if (cd > REST_SEC) {
    const w0 = cd - REST_SEC;
    if (t < w0) return true;
    if (t < cd) return false;
    return ((t - cd) % CYCLE_SEC) < WORK_SEC;
  }
  if (cd > 0) {
    if (t < cd) return false;
    return ((t - cd) % CYCLE_SEC) < WORK_SEC;
  }
  return (t % CYCLE_SEC) < WORK_SEC;
}

function formatSavedShort(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + '分';
  const hrs = s / 3600;
  if (hrs >= 24) {
    const d = Math.floor(hrs / 24);
    const h = Math.round(hrs % 24);
    return h > 0 ? (d + '天' + h + '时') : (d + '天');
  }
  return (Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1)) + '时';
}

/**
 * 统一计算单个升级工位的真实剩余时间、真实完工时间戳与助手标签。
 *
 * @param {object} p
 * @param {number} p.rawTimer      JSON 原始 timer（秒）
 * @param {number} p.exportTs      JSON 导出 Unix 秒级时间戳
 * @param {number} [p.nowMs]       当前毫秒时间戳
 * @param {string} p.track         'builder' | 'lab' | 'pet' | 'builderBase' | 'crafted'
 * @param {boolean} [p.jsonRecurrent] JSON 条目自带的 helper_recurrent
 * @param {object} [p.speedHelpers] extractSpeedHelpers(rawObj) 的结果
 * @param {boolean} [p.useHelpers=true] 是否启用常驻助手自动推算
 * @param {object} [p.calibration] 单条手动校正 { savedSec, recurrentOverride }
 */
function computeSlotTiming(p) {
  const nowMs = Number(p.nowMs || Date.now());
  const nowSec = Math.floor(nowMs / 1000);
  const rawTimer = Math.max(1, Math.round(Number(p.rawTimer || 0)));
  const exportTs = Number(p.exportTs || 0);
  const hasValidTs = exportTs > 1000000000;
  const elapsedWall = hasValidTs ? Math.max(0, nowSec - exportTs) : 0;

  const cal = (p.calibration && typeof p.calibration === 'object') ? p.calibration : null;
  const manualSavedSec = Math.max(0, Math.round(Number((cal && cal.savedSec) || 0)));
  const baseTimer = Math.max(0, rawTimer - manualSavedSec);

  const track = p.track || '';
  const sh = p.speedHelpers || {};
  const helperLevel = track === 'builder'
    ? Number(sh.apprenticeLv || 0)
    : (track === 'lab' ? Number(sh.labAssistantLv || 0) : 0);
  const helperCooldown = track === 'builder'
    ? Number(sh.apprenticeCooldown || 0)
    : (track === 'lab' ? Number(sh.labAssistantCooldown || 0) : 0);
  const helperShortName = track === 'lab' ? '实验助手' : '学徒';

  const recurrentOverride = cal ? cal.recurrentOverride : null;
  const isRecurrent = recurrentOverride !== null && recurrentOverride !== undefined
    ? !!recurrentOverride
    : !!p.jsonRecurrent;
  const applyRecurrent = isRecurrent && helperLevel > 0 && (p.useHelpers !== false || recurrentOverride === true);

  const totalWallSec = applyRecurrent
    ? calcWallSecondsWithRecurrentHelper(baseTimer, helperLevel, helperCooldown)
    : baseTimer;

  const savedByRecurrentSec = Math.max(0, baseTimer - totalWallSec);
  const savedTotalSec = manualSavedSec + savedByRecurrentSec;
  const finishAtMs = hasValidTs
    ? (exportTs + totalWallSec) * 1000
    : (nowMs + totalWallSec * 1000);
  const remSec = Math.max(0, Math.ceil((finishAtMs - nowMs) / 1000));
  const boostingNow = applyRecurrent && remSec > 0 && isHelperBoostingAt(elapsedWall, helperCooldown);

  let helperTag = '';
  if (applyRecurrent) {
    helperTag = helperShortName + '常驻' + (savedByRecurrentSec >= 1800 ? (' -' + formatSavedShort(savedByRecurrentSec)) : '');
  } else if (isRecurrent && helperLevel === 0) {
    helperTag = helperShortName + '常驻';
  }
  if (manualSavedSec > 0) {
    const manualTag = '已加速 -' + formatSavedShort(manualSavedSec);
    helperTag = helperTag ? (helperTag + ' · ' + manualTag) : manualTag;
  }

  return {
    rawTimer,
    effectiveTotalWallSec: totalWallSec,
    finishAtMs,
    remSec,
    done: remSec === 0,
    isRecurrent,
    applyRecurrent,
    boostingNow,
    helperLevel,
    helperShortName,
    manualSavedSec,
    savedByRecurrentSec,
    savedTotalSec,
    hasManualCalibration: manualSavedSec > 0 || (recurrentOverride !== null && recurrentOverride !== undefined),
    helperTag
  };
}

module.exports = {
  WORK_SEC,
  REST_SEC,
  CYCLE_SEC,
  BUILDER_POTION_SAVE_SEC,
  RESEARCH_POTION_SAVE_SEC,
  getAccountCalibrations,
  addOneOffBoost,
  addBatchBoost,
  setRecurrentOverride,
  resetItemCalibration,
  clearAccountCalibrations,
  extractSpeedHelpers,
  calcWallSecondsWithRecurrentHelper,
  isHelperBoostingAt,
  formatSavedShort,
  computeSlotTiming
};
