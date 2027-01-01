// utils/villageJsonAdapter.js
// 部落冲突游戏内导出 JSON -> 标准 Player 对象适配器（国服 / 国际服导出通用，零分包依赖）

const bundledArmyIdMap = require('../army-id-map.latest.js');
const { translateItemName } = require('./cocI18n');
const { VILLAGE_EXPORT_PREFIX, VILLAGE_SUMMARY_PREFIX } = require('./storageKeys');
const upgradeBoostEngine = require('./upgradeBoostEngine');

// 主世界建筑名称（用于正在升级倒计时展示）
const HOME_BUILDING_NAMES = {
  1000000: '兵营',
  1000001: '大本营',
  1000002: '圣水收集器',
  1000003: '圣水瓶',
  1000004: '金矿',
  1000005: '储金罐',
  1000006: '训练营',
  1000007: '实验室',
  1000008: '加农炮',
  1000009: '箭塔',
  1000010: '城墙',
  1000011: '法师塔',
  1000012: '防空火箭',
  1000013: '迫击炮',
  1000014: '部落城堡',
  1000015: '建筑工人小屋',
  1000019: '特斯拉电磁塔',
  1000020: '法术工厂',
  1000021: 'X连弩',
  1000023: '暗黑重油钻井',
  1000024: '暗黑重油罐',
  1000026: '暗黑训练营',
  1000027: '地狱之塔',
  1000028: '空气炮',
  1000029: '暗黑法术工厂',
  1000031: '天鹰火炮',
  1000032: '炸弹塔',
  1000059: '攻城机器工坊',
  1000064: 'B.O.B小屋',
  1000067: '投石炮',
  1000068: '战宠小屋',
  1000070: '铁匠铺',
  1000071: '英雄殿堂',
  1000072: '法术塔',
  1000077: '巨石碑',
  1000079: '复合机械塔',
  1000084: '多人箭塔',
  1000085: '跳弹加农炮',
  1000086: '反击之塔',
  1000089: '火焰喷射器',
  1000093: '帮手小屋',
  1000097: '精制台',
  1000102: '超级法师塔',
  1000105: '守护者神殿',
  1000106: '小队训练营',
  1000107: '尖刺塔',
  1000108: '爆竹塔',
  12000000: '隐形炸弹',
  12000001: '隐形弹簧',
  12000002: '巨型炸弹',
  12000005: '空中炸弹',
  12000006: '搜空地雷',
  12000008: '骷髅陷阱',
  12000016: '飓风陷阱',
  12000020: '终极炸弹'
};

// 夜世界官方 ID 映射（buildings2 / heroes2 / units2）
const BUILDER_HALL_ID = 1000034;

const BUILDER_BUILDING_NAMES = {
  1000033: '夜世界城墙',
  1000034: '建筑大师大本营',
  1000035: '圣水收集器',
  1000036: '圣水瓶',
  1000037: '金矿',
  1000038: '储金罐',
  1000039: '建筑大师训练营',
  1000040: '建筑大师小屋',
  1000041: '箭塔',
  1000042: '兵营',
  1000043: '双管加农炮',
  1000044: '加农炮',
  1000045: '时光钟楼',
  1000046: '星空实验室',
  1000048: '防空火炮',
  1000049: '宝石矿井',
  1000050: '隐形电磁塔',
  1000051: '多管迫击炮',
  1000052: '撼地巨石',
  1000053: '战斗机器祭坛',
  1000054: '防空炸弹发射器',
  1000055: '守卫岗哨',
  1000056: '熔岩火炮',
  1000057: '巨型电磁塔',
  1000058: '熔岩发射器',
  1000063: '治疗小屋',
  1000065: 'O.T.T.O前哨站',
  1000078: 'X连弩(夜)',
  1000080: '战斗直升机祭坛',
  1000081: '增援营',
  1000082: '增援营'
};

const BUILDER_HERO_ID_MAP = {
  28000003: { name: 'Battle Machine', maxLevel: 35 },
  28000005: { name: 'Battle Copter', maxLevel: 35 }
};

const BUILDER_TROOP_ID_MAP = {
  4000031: { name: 'Raged Barbarian', maxLevel: 20 },
  4000032: { name: 'Sneaky Archer', maxLevel: 20 },
  4000033: { name: 'Boxer Giant', maxLevel: 20 },
  4000034: { name: 'Beta Minion', maxLevel: 20 },
  4000035: { name: 'Bomber', maxLevel: 20 },
  4000036: { name: 'Baby Dragon', maxLevel: 20 },
  4000037: { name: 'Cannon Cart', maxLevel: 20 },
  4000038: { name: 'Night Witch', maxLevel: 20 },
  4000041: { name: 'Drop Ship', maxLevel: 20 },
  4000042: { name: 'Power P.E.K.K.A', maxLevel: 20 },
  4000070: { name: 'Hog Glider', maxLevel: 20 },
  4000106: { name: 'Electrofire Wizard', maxLevel: 20 }
};

// 史诗装备集合（满级 27，其余普通装备满级 18；特例上限见 EQUIPMENT_MAX_OVERRIDES）
const EPIC_EQUIPMENT_SET = new Set([
  'Giant Gauntlet', 'Spiky Ball', 'Snake Bracelet', 'Stick Horse', 'Blizzard Axe',
  'Frozen Arrow', 'Magic Mirror', 'Action Figure', 'Monolith Arrow',
  'Fireball', 'Heroic Torch', 'Lavaloon Puppet',
  'Rocket Spear', 'Electro Boots', 'Frost Flake',
  'Meteor Staff', 'Dark Crown', 'Portal Pendant',
  'Rocket Backpack', 'Revenge Deck'
]);

// 特殊上限装备（传奇品质装备暴雪战斧满级 33）
const EQUIPMENT_MAX_OVERRIDES = {
  'Blizzard Axe': 33
};

// 主世界各单位当前版本满级参考（19本，确保 JSON 无 maxLevel 字段时仍可精准判定满级）
const HOME_HERO_MAX = {
  'Barbarian King': 115,
  'Archer Queen': 115,
  'Grand Warden': 90,
  'Royal Champion': 60,
  'Minion Prince': 100,
  'Dragon Duke': 30
};

const HOME_UNIT_MAX = {
  'Barbarian': 14, 'Archer': 15, 'Goblin': 11, 'Giant': 15, 'Wall Breaker': 15,
  'Balloon': 14, 'Wizard': 15, 'Healer': 12, 'Dragon': 14, 'P.E.K.K.A': 14,
  'Minion': 15, 'Hog Rider': 16, 'Valkyrie': 13, 'Golem': 16, 'Witch': 9,
  'Lava Hound': 9, 'Bowler': 11, 'Baby Dragon': 13, 'Miner': 13, 'Yeti': 9,
  'Ice Golem': 9, 'Electro Dragon': 10, 'Dragon Rider': 7, 'Headhunter': 5,
  'Electro Titan': 6, 'Apprentice Warden': 4, 'Root Rider': 5, 'Druid': 7,
  'Thrower': 5, 'Furnace': 4, 'Meteor Golem': 4, 'Ruin Witch': 5,
  // 攻城器械
  'Wall Wrecker': 6, 'Battle Blimp': 6, 'Stone Slammer': 6, 'Siege Barracks': 6,
  'Log Launcher': 6, 'Flame Flinger': 6, 'Battle Drill': 6, 'Troop Launcher': 4, 'Sky Wagon': 4,
  // 19本小队
  'Barch Squad': 3, 'Giant Wizard Squad': 3, 'Wall Breaker Squad': 3, 'Minion Squad': 3,
  'Balloon Squad': 3, 'Golem Witch Squad': 3, 'Hog Rider Squad': 3, 'Miner Squad': 3,
  'Healer Squad': 3, 'P.E.K.K.A Titan Squad': 3, 'Dragons Squad': 3, 'Baby Dragon Squad': 3,
  // 法术
  'Lightning Spell': 14, 'Healing Spell': 13, 'Rage Spell': 7, 'Jump Spell': 5,
  'Freeze Spell': 8, 'Poison Spell': 13, 'Earthquake Spell': 8, 'Haste Spell': 8,
  'Clone Spell': 9, 'Skeleton Spell': 8, 'Bat Spell': 9, 'Invisibility Spell': 4,
  'Recall Spell': 7, 'Overgrowth Spell': 5, 'Revive Spell': 5, 'Ice Block Spell': 6,
  'Totem Spell': 5, 'Angry Spell': 4, 'Heroic Spell': 4,
  // 战宠
  'L.A.S.S.I': 15, 'Mighty Yak': 15, 'Electro Owl': 15, 'Unicorn': 15,
  'Frosty': 15, 'Diggy': 15, 'Poison Lizard': 15, 'Phoenix': 10,
  'Spirit Fox': 10, 'Angry Jelly': 15, 'Sneezy': 10, 'Greedy Raven': 10
};

// 大本守卫短 ID（国际服 1070000xx / 国服 1610000xx 通用）
const GUARDIAN_SHORT_ID_MAP = {
  0: { name: 'Longshot', cn: '远袭者', maxLevel: 5 },
  1: { name: 'Smasher', cn: '粉碎者', maxLevel: 10 },
  8: { name: 'Logger', cn: '伐木者', maxLevel: 5 }
};

// 村落助手短 ID（国际服 930000xx / 国服 1240000xx 通用）
const HELPER_SHORT_ID_MAP = {
  0: { name: "Builder's Apprentice", cn: '建筑工人学徒', maxLevel: 8 },
  1: { name: 'Lab Assistant', cn: '实验助手', maxLevel: 12 },
  2: { name: 'Alchemist', cn: '炼金术士', maxLevel: 7 }
};

// 工艺台限时防御与模块短 ID（国际服 103/102 段 / 国服 152/151 段通用）
const CRAFTED_DEFENSE_SHORT_MAP = {
  11: { name: 'Hot Candle', cn: '热蜡烛' },
  12: { name: 'Hero Hunter', cn: '英雄猎手' },
  13: { name: 'Cake-A-Pult', cn: '蛋糕投石机' },
  // Season 5 新三件：短 ID 14/15/16 为顺延推测，待真机导出 JSON 验证后修正
  14: { name: 'Rocket Artillery', cn: '火箭炮' },
  15: { name: 'Mini-Minion Hive', cn: '迷你亡灵巢穴' },
  16: { name: 'Goblin Thrower', cn: '哥布林发射器' }
};

const CRAFTED_MODULE_SHORT_MAP = {
  33: { cn: '生命', maxLevel: 10 },
  34: { cn: '伤害', maxLevel: 10 },
  35: { cn: '持续', maxLevel: 10 },
  36: { cn: '生命', maxLevel: 10 },
  37: { cn: '伤害', maxLevel: 10 },
  38: { cn: '毒药', maxLevel: 10 },
  39: { cn: '生命', maxLevel: 10 },
  40: { cn: '伤害', maxLevel: 10 },
  41: { cn: '溅射', maxLevel: 10 },
  // Season 5 模块短 ID 42-50 为顺延推测，第三模块名按机制推测（火箭炮溅射/迷你亡灵巢穴数量/哥布林发射器数量），待真机导出 JSON 验证
  42: { cn: '生命', maxLevel: 10 },
  43: { cn: '伤害', maxLevel: 10 },
  44: { cn: '溅射', maxLevel: 10 },
  45: { cn: '生命', maxLevel: 10 },
  46: { cn: '伤害', maxLevel: 10 },
  47: { cn: '数量', maxLevel: 10 },
  48: { cn: '生命', maxLevel: 10 },
  49: { cn: '伤害', maxLevel: 10 },
  50: { cn: '数量', maxLevel: 10 }
};

// 从 army-id-map.latest.js 构建 fullId 与短 ID 反向索引（自动兼容国际服/国服表段偏移）
function buildReverseLookup() {
  const byFullId = {};
  const byShortId = {};
  const groups = ['heroes', 'pets', 'equipment', 'troops', 'sieges', 'squads', 'spells'];
  groups.forEach((grp) => {
    const table = bundledArmyIdMap[grp] || {};
    byShortId[grp] = {};
    Object.keys(table).forEach((k) => {
      const entry = table[k];
      if (entry && entry.fullId && entry.name) {
        const fid = Number(entry.fullId);
        const info = { name: entry.name, group: grp };
        byFullId[fid] = info;
        byShortId[grp][fid % 1000000] = info;
      }
    });
  });
  return { byFullId, byShortId };
}

const LOOKUP = buildReverseLookup();
const FULL_ID_MAP = LOOKUP.byFullId;
const SHORT_ID_MAP = LOOKUP.byShortId;

function resolveEquipmentInfo(rawId) {
  const id = Number(rawId);
  if (!Number.isFinite(id) || id <= 0) return null;
  if (FULL_ID_MAP[id] && FULL_ID_MAP[id].group === 'equipment') return FULL_ID_MAP[id];
  const sid = id % 1000000;
  return (SHORT_ID_MAP.equipment && SHORT_ID_MAP.equipment[sid]) || null;
}

function resolveGuardianInfo(rawId) {
  const id = Number(rawId);
  if (!Number.isFinite(id) || id <= 0) return null;
  return GUARDIAN_SHORT_ID_MAP[id % 1000000] || null;
}

function parseCraftedDefenses(buildings, elapsedSec) {
  const station = (buildings || []).find((b) => b && Number(b.data) === 1000097 && Array.isArray(b.types));
  if (!station) return { defenses: [], activeTimers: [] };
  const defenses = [];
  const activeTimers = [];
  station.types.forEach((t, tIdx) => {
    if (!t) return;
    const tId = Number(t.data || 0);
    const tSid = tId % 1000000;
    const tMeta = CRAFTED_DEFENSE_SHORT_MAP[tSid] || { name: 'Crafted #' + tSid, cn: '限时防御 #' + tSid };
    let totalLv = 0;
    let totalMax = 0;
    const modules = (Array.isArray(t.modules) ? t.modules : []).map((m, mIdx) => {
      const mId = Number(m && m.data || 0);
      const mSid = mId % 1000000;
      const mMeta = CRAFTED_MODULE_SHORT_MAP[mSid] || { cn: '模块' + (mIdx + 1), maxLevel: 10 };
      const lvl = Number(m && (m.lvl != null ? m.lvl : m.level) || 0);
      const maxLevel = Math.max(lvl, mMeta.maxLevel || 10);
      totalLv += lvl;
      totalMax += maxLevel;
      if (m && m.timer && Number(m.timer) > 0) {
        const remSec = Math.max(0, Number(m.timer) - (elapsedSec || 0));
        activeTimers.push({
          key: 'crafted_' + tId + '_' + mId + '_' + mIdx,
          cat: '精制台',
          name: tMeta.cn + '·' + mMeta.cn,
          fromLv: lvl,
          toLv: lvl + 1,
          remSec,
          remText: formatShortDuration(remSec),
          done: remSec === 0
        });
      }
      return {
        id: mId,
        label: mMeta.cn,
        lvl,
        maxLevel,
        isMax: lvl >= maxLevel
      };
    });
    const pct = totalMax > 0 ? Math.round((totalLv / totalMax) * 100) : 0;
    defenses.push({
      id: tId || ('t_' + tIdx),
      name: tMeta.cn,
      enName: tMeta.name,
      totalLv,
      totalMax,
      pct,
      isMax: totalMax > 0 && totalLv >= totalMax,
      modules
    });
  });
  return { defenses, activeTimers };
}

function parseHelpers(rawHelpers) {
  if (!Array.isArray(rawHelpers) || !rawHelpers.length) return [];
  return rawHelpers.map((h) => {
    if (!h) return null;
    const id = Number(h.data || 0);
    const sid = id % 1000000;
    const meta = HELPER_SHORT_ID_MAP[sid];
    if (!meta) return null;
    const lvl = Number(h.lvl != null ? h.lvl : (h.level || 0));
    const maxLevel = Math.max(lvl, meta.maxLevel || lvl || 1);
    const cooldown = Math.max(0, Math.round(Number(h.helper_cooldown || h.cooldown || 0)));
    return {
      id,
      name: meta.cn,
      enName: meta.name,
      lvl,
      maxLevel,
      cooldown,
      isMax: lvl >= maxLevel
    };
  }).filter(Boolean);
}

function normalizeTag(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.startsWith('#') ? s : ('#' + s);
}

// 容错解析 JSON：允许剪贴板里首尾夹杂多余说明文字或 BOM
function parseRawVillageJson(input) {
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    return input;
  }
  let text = String(input || '').replace(/^\uFEFF/, '').trim();
  if (!text) {
    throw new Error('JSON 内容为空，请先在游戏内复制导出数据');
  }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1);
  }
  let obj = null;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    throw new Error('JSON 格式不正确，请确认完整复制了游戏内导出的数据');
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('无效的 JSON 对象');
  }
  const keys = ['buildings', 'heroes', 'units', 'spells', 'equipment', 'pets', 'buildings2', 'heroes2', 'units2'];
  const hasAny = keys.some((k) => Array.isArray(obj[k]) && obj[k].length > 0);
  if (!hasAny) {
    throw new Error('未识别到部落冲突村庄数据（缺少 buildings/heroes/units 字段）');
  }
  return obj;
}

function pad2(n) {
  return n < 10 ? ('0' + n) : String(n);
}

// 分级精度倒计时：>=1天显示「天+时」，1小时~1天显示「时+分」，<1小时显示「分+秒」
function formatPreciseCountdown(sec, doneLabel) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s === 0) return doneLabel || '已完工';
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (days > 0) {
    return days + '天' + (hours > 0 ? (hours + '时') : '');
  }
  if (hours > 0) {
    return mins > 0 ? (hours + '时' + mins + '分') : (hours + '小时');
  }
  if (mins > 0) {
    return mins + '分' + pad2(secs) + '秒';
  }
  return secs + '秒';
}

function formatShortDuration(sec) {
  return formatPreciseCountdown(sec, '已完成');
}

function formatRelativeTime(tsMs) {
  const t = Number(tsMs || 0);
  if (!t) return '刚刚同步';
  const diffMin = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (diffMin < 2) return '刚刚同步';
  if (diffMin < 60) return diffMin + ' 分钟前';
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return diffHr + ' 小时前';
  const diffDay = Math.floor(diffHr / 24);
  return diffDay + ' 天前';
}

function resolveNameForId(id, secKey) {
  if (secKey === 'guardians') {
    const g = resolveGuardianInfo(id);
    if (g) return g.cn;
  }
  if (secKey === 'buildings2' && BUILDER_BUILDING_NAMES[id]) return BUILDER_BUILDING_NAMES[id];
  if (HOME_BUILDING_NAMES[id]) return HOME_BUILDING_NAMES[id];
  if (BUILDER_BUILDING_NAMES[id]) return BUILDER_BUILDING_NAMES[id];
  if (FULL_ID_MAP[id]) return translateItemName(FULL_ID_MAP[id].name) || FULL_ID_MAP[id].name;
  if (BUILDER_HERO_ID_MAP[id]) return translateItemName(BUILDER_HERO_ID_MAP[id].name) || BUILDER_HERO_ID_MAP[id].name;
  if (BUILDER_TROOP_ID_MAP[id]) return translateItemName(BUILDER_TROOP_ID_MAP[id].name) || BUILDER_TROOP_ID_MAP[id].name;
  if (id === BUILDER_HALL_ID) return '建筑大师大本营';
  return '建筑/科技 #' + id;
}

// 统计 JSON 中的藏品数量（皮肤 / 场景 / 装饰 / 障碍物 / 营房部件 / 表情），0 额外图片开销
function parseCollections(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const skinsHome = Array.isArray(rawObj.skins) ? rawObj.skins : [];
  const skinsBuilder = Array.isArray(rawObj.skins2) ? rawObj.skins2 : [];
  const sceneriesHome = Array.isArray(rawObj.sceneries) ? rawObj.sceneries : [];
  const sceneriesBuilder = Array.isArray(rawObj.sceneries2) ? rawObj.sceneries2 : [];
  const decosHome = Array.isArray(rawObj.decos) ? rawObj.decos : [];
  const decosBuilder = Array.isArray(rawObj.decos2) ? rawObj.decos2 : [];
  const obstaclesHome = Array.isArray(rawObj.obstacles) ? rawObj.obstacles : [];
  const obstaclesBuilder = Array.isArray(rawObj.obstacles2) ? rawObj.obstacles2 : [];
  const houseParts = Array.isArray(rawObj.house_parts) ? rawObj.house_parts : [];
  const emotes = Array.isArray(rawObj.emotes) ? rawObj.emotes : [];

  const sumCnt = (arr) => arr.reduce((acc, it) => acc + Math.max(1, Number((it && it.cnt) || 1)), 0);
  const skinsCount = skinsHome.length + skinsBuilder.length;
  const sceneriesCount = sceneriesHome.length + sceneriesBuilder.length;
  const decosKinds = decosHome.length + decosBuilder.length;
  const decosTotal = sumCnt(decosHome) + sumCnt(decosBuilder);
  const obstaclesKinds = obstaclesHome.length + obstaclesBuilder.length;
  const obstaclesTotal = sumCnt(obstaclesHome) + sumCnt(obstaclesBuilder);
  const housePartsCount = houseParts.length;
  const emotesCount = emotes.length;

  const hasAny = (skinsCount + sceneriesCount + decosKinds + obstaclesKinds + housePartsCount + emotesCount) > 0;
  if (!hasAny) return null;

  // 粗略识别国服专属高号段藏品（皮肤 >= 52000400、场景 >= 60000500、装饰 >= 18000250）
  const cnExclusiveGuess =
    skinsHome.filter((id) => Number(id) >= 52000400).length +
    sceneriesHome.filter((id) => Number(id) >= 60000500).length +
    decosHome.filter((d) => Number(d && d.data) >= 18000250).length;

  return {
    items: [
      { key: 'skins', label: '英雄皮肤', val: String(skinsCount), sub: skinsBuilder.length > 0 ? ('含夜世界 ' + skinsBuilder.length) : '已拥有' },
      { key: 'sceneries', label: '村庄场景', val: String(sceneriesCount), sub: sceneriesBuilder.length > 0 ? ('含夜世界 ' + sceneriesBuilder.length) : '已拥有' },
      { key: 'decos', label: '限定装饰', val: decosKinds + '种', sub: '共 ' + decosTotal + ' 件' },
      { key: 'obstacles', label: '障碍物', val: obstaclesKinds + '种', sub: '共 ' + obstaclesTotal + ' 处' },
      { key: 'house', label: '都城营房', val: String(housePartsCount), sub: '已解锁部件' },
      { key: 'emotes', label: '表情', val: String(emotesCount), sub: '已解锁' }
    ],
    cnExclusiveGuess
  };
}

/**
 * 将游戏内导出的 JSON 转换为与国际服 Clash API 100% 同构的标准 player 对象
 */
function adaptVillageJsonToPlayer(rawInput, meta) {
  const raw = parseRawVillageJson(rawInput);
  const opt = meta || {};
  const tag = normalizeTag(raw.tag || opt.playerTag || '#CNLOCAL');
  const customName = String(opt.customName || opt.playerName || '').trim();
  const displayName = customName || ('国服首领 ' + tag);

  // 1. 识别主世界大本营与夜世界建筑大师大本等级
  let townHallLevel = 0;
  let wallCount = 0;
  (raw.buildings || []).forEach((b) => {
    if (!b) return;
    const id = Number(b.data);
    const lv = Number(b.lvl != null ? b.lvl : (b.level || 0));
    if (id === 1000001) townHallLevel = Math.max(townHallLevel, lv);
    if (id === 1000010) wallCount += Math.max(1, Number(b.cnt || 1));
  });
  if (!townHallLevel) townHallLevel = 1;

  let builderHallLevel = 0;
  (raw.buildings2 || []).forEach((b) => {
    if (!b) return;
    if (Number(b.data) === BUILDER_HALL_ID) {
      builderHallLevel = Math.max(builderHallLevel, Number(b.lvl != null ? b.lvl : (b.level || 0)));
    }
  });

  // 2. 英雄（主世界 + 夜世界）
  const heroes = [];
  (raw.heroes || []).forEach((h) => {
    if (!h) return;
    const info = FULL_ID_MAP[Number(h.data)];
    if (!info || info.group !== 'heroes') return;
    const lv = Number(h.lvl != null ? h.lvl : (h.level || 0));
    const maxLv = Math.max(lv, HOME_HERO_MAX[info.name] || lv || 1);
    heroes.push({
      name: info.name,
      level: lv,
      maxLevel: maxLv,
      village: 'home',
      equipment: []
    });
  });

  (raw.heroes2 || []).forEach((h) => {
    if (!h) return;
    const info = BUILDER_HERO_ID_MAP[Number(h.data)];
    if (!info) return;
    const lv = Number(h.lvl != null ? h.lvl : (h.level || 0));
    heroes.push({
      name: info.name,
      level: lv,
      maxLevel: Math.max(lv, info.maxLevel),
      village: 'builderBase'
    });
  });

  // 3. 英雄装备（兼容国际服 900000xx 与国服 106000xx，及多字段名）
  const heroEquipment = [];
  const seenEquip = {};
  const rawEquipmentList = raw.equipment || raw.hero_equipment || raw.equipments || raw.heroEquipment || [];
  (Array.isArray(rawEquipmentList) ? rawEquipmentList : []).forEach((eq) => {
    if (!eq) return;
    const info = resolveEquipmentInfo(eq.data);
    if (!info || seenEquip[info.name]) return;
    seenEquip[info.name] = true;
    const lv = Number(eq.lvl != null ? eq.lvl : (eq.level || 0));
    const defaultMax = EQUIPMENT_MAX_OVERRIDES[info.name] || (EPIC_EQUIPMENT_SET.has(info.name) ? 27 : 18);
    heroEquipment.push({
      name: info.name,
      level: lv,
      maxLevel: Math.max(lv, defaultMax),
      village: 'home'
    });
  });

  // 4. 兵种 + 攻城器械 + 小队 + 战宠 + 夜世界兵种（统一写入 troops，与国际服 API 完全一致）
  const troops = [];
  const seenHomeTroop = {};

  (raw.units || []).forEach((u) => {
    if (!u) return;
    const info = FULL_ID_MAP[Number(u.data)];
    if (!info) return;
    if (seenHomeTroop[info.name]) return;
    seenHomeTroop[info.name] = true;
    const lv = Number(u.lvl != null ? u.lvl : (u.level || 0));
    const maxLv = Math.max(lv, HOME_UNIT_MAX[info.name] || lv || 1);
    troops.push({
      name: info.name,
      level: lv,
      maxLevel: maxLv,
      village: 'home'
    });
  });

  (raw.siege_machines || []).forEach((u) => {
    if (!u) return;
    const info = FULL_ID_MAP[Number(u.data)];
    if (!info || seenHomeTroop[info.name]) return;
    seenHomeTroop[info.name] = true;
    const lv = Number(u.lvl != null ? u.lvl : (u.level || 0));
    troops.push({
      name: info.name,
      level: lv,
      maxLevel: Math.max(lv, HOME_UNIT_MAX[info.name] || lv || 1),
      village: 'home'
    });
  });

  (raw.pets || []).forEach((p) => {
    if (!p) return;
    const info = FULL_ID_MAP[Number(p.data)];
    if (!info || seenHomeTroop[info.name]) return;
    seenHomeTroop[info.name] = true;
    const lv = Number(p.lvl != null ? p.lvl : (p.level || 0));
    troops.push({
      name: info.name,
      level: lv,
      maxLevel: Math.max(lv, HOME_UNIT_MAX[info.name] || lv || 1),
      village: 'home'
    });
  });

  (raw.units2 || []).forEach((u) => {
    if (!u) return;
    const info = BUILDER_TROOP_ID_MAP[Number(u.data)];
    if (!info) return;
    const lv = Number(u.lvl != null ? u.lvl : (u.level || 0));
    troops.push({
      name: info.name,
      level: lv,
      maxLevel: Math.max(lv, info.maxLevel),
      village: 'builderBase'
    });
  });

  // 5. 法术
  const spells = [];
  (raw.spells || []).forEach((s) => {
    if (!s) return;
    const info = FULL_ID_MAP[Number(s.data)];
    if (!info) return;
    const lv = Number(s.lvl != null ? s.lvl : (s.level || 0));
    spells.push({
      name: info.name,
      level: lv,
      maxLevel: Math.max(lv, HOME_UNIT_MAX[info.name] || lv || 1),
      village: 'home'
    });
  });

  // 6. 正在升级中的项目与实时剩余时间
  const exportTsSec = Number(raw.timestamp || 0);
  const importedAt = Number(opt.importedAt || (exportTsSec > 1000000000 ? exportTsSec * 1000 : Date.now()));
  const baseSec = exportTsSec > 1000000000 ? exportTsSec : Math.floor(importedAt / 1000);
  const elapsedSec = Math.max(0, Math.floor(Date.now() / 1000) - baseSec);

  const speedHelpers = upgradeBoostEngine.extractSpeedHelpers(raw);
  const calibrations = upgradeBoostEngine.getAccountCalibrations(tag, exportTsSec);
  const nowMs = Date.now();
  const activeUpgrades = [];
  const timerSections = [
    { key: 'buildings', cat: '建筑', track: 'builder' },
    { key: 'traps', cat: '陷阱', track: 'builder' },
    { key: 'heroes', cat: '英雄', track: 'builder' },
    { key: 'guardians', cat: '守护者', track: 'builder' },
    { key: 'units', cat: '实验室', track: 'lab' },
    { key: 'siege_machines', cat: '实验室', track: 'lab' },
    { key: 'spells', cat: '实验室', track: 'lab' },
    { key: 'pets', cat: '战宠', track: 'pet' },
    { key: 'buildings2', cat: '夜世界', track: 'builderBase' },
    { key: 'heroes2', cat: '夜世界', track: 'builderBase' },
    { key: 'units2', cat: '夜世界', track: 'builderBase' }
  ];

  timerSections.forEach((sec) => {
    const arr = Array.isArray(raw[sec.key]) ? raw[sec.key] : [];
    arr.forEach((item, idx) => {
      if (!item || !item.timer || Number(item.timer) <= 0) return;
      const id = Number(item.data);
      const curLv = Number(item.lvl != null ? item.lvl : (item.level || 0));
      const itemKey = sec.key + '_' + id + '_' + idx;
      const timing = upgradeBoostEngine.computeSlotTiming({
        rawTimer: Number(item.timer),
        exportTs: exportTsSec,
        nowMs,
        track: sec.track,
        jsonRecurrent: !!item.helper_recurrent,
        speedHelpers,
        useHelpers: true,
        calibration: calibrations[itemKey]
      });
      activeUpgrades.push({
        key: itemKey,
        cat: sec.cat,
        name: resolveNameForId(id, sec.key),
        fromLv: curLv,
        toLv: curLv + 1,
        finishAtMs: timing.finishAtMs,
        helperTag: timing.helperTag,
        remSec: timing.remSec,
        remText: formatShortDuration(timing.remSec),
        done: timing.done
      });
    });
  });

  // 工艺台（限时防御）模块解析与倒计时
  const craftedParsed = parseCraftedDefenses(raw.buildings || [], elapsedSec);
  if (craftedParsed.activeTimers.length > 0) {
    craftedParsed.activeTimers.forEach((t) => activeUpgrades.push(t));
  }
  const helpersList = parseHelpers(raw.helpers);
  activeUpgrades.sort((a, b) => a.remSec - b.remSec);

  // 7. 英雄/装备/科技汇总
  const homeHeroes = heroes.filter((h) => h.village === 'home');
  const heroTotalLevel = homeHeroes.reduce((sum, h) => sum + (h.level || 0), 0);
  const heroMaxTotal = homeHeroes.reduce((sum, h) => sum + (h.maxLevel || 0), 0);
  const equipmentOwned = heroEquipment.length;
  const equipmentMaxed = heroEquipment.filter((e) => e.level >= e.maxLevel && e.maxLevel > 0).length;

  // 若外部已存精准全村完成度则优先使用，否则按英雄+装备+科技快速估算
  let overallPct = typeof opt.overallPct === 'number' && opt.overallPct > 0 ? opt.overallPct : 0;
  if (!overallPct) {
    let doneSum = 0;
    let totalSum = 0;
    homeHeroes.forEach((h) => { doneSum += h.level; totalSum += h.maxLevel; });
    heroEquipment.forEach((e) => { doneSum += e.level; totalSum += e.maxLevel; });
    troops.filter((t) => t.village === 'home').forEach((t) => { doneSum += t.level; totalSum += t.maxLevel; });
    spells.forEach((s) => { doneSum += s.level; totalSum += s.maxLevel; });
    overallPct = totalSum > 0 ? Number(((doneSum / totalSum) * 100).toFixed(1)) : 0;
  }

  return {
    tag,
    name: displayName,
    region: 'cn',
    isCn: true,
    verified: false,
    expLevel: 0,
    townHallLevel,
    builderHallLevel,
    trophies: 0,
    bestTrophies: 0,
    builderBaseTrophies: 0,
    bestBuilderBaseTrophies: 0,
    warStars: 0,
    donations: 0,
    donationsReceived: 0,
    attackWins: 0,
    defenseWins: 0,
    clan: opt.clanName ? { tag: '', name: opt.clanName, clanLevel: 0 } : null,
    heroes,
    heroEquipment,
    troops,
    spells,
    cnMeta: {
      exportTimestamp: exportTsSec,
      importedAt,
      syncTimeText: formatRelativeTime(importedAt),
      heroTotalLevel,
      heroMaxTotal,
      equipmentOwned,
      equipmentMaxed,
      wallCount,
      overallPct,
      craftedDefenses: craftedParsed.defenses,
      helpers: helpersList,
      activeUpgrades,
      activeUpgradeCount: activeUpgrades.filter((u) => !u.done).length,
      doneUpgradeCount: activeUpgrades.filter((u) => u.done).length,
      nextUpgrade: activeUpgrades.find((u) => !u.done) || activeUpgrades[0] || null
    }
  };
}

// 为国际服/国服首页生成「即将完工」升级快报卡片数据（带精准时间进度条，零分包依赖）
function getHomeUpgradeCard(tag, fallbackNextUpgrade, fallbackActiveCount) {
  const norm = normalizeTag(tag);
  const clean = norm ? norm.replace(/^#/, '') : '';
  const nowSec = Math.floor(Date.now() / 1000);

  function buildCardFromTimers(timers, exportTs) {
    if (!Array.isArray(timers) || !timers.length) return null;
    const nowMs = Date.now();
    const elapsedSec = exportTs > 1000000000 ? Math.max(0, nowSec - exportTs) : 0;
    const computed = timers.map((t) => {
      const rawTimer = Math.max(1, Number(t.rawTimer || t.timer || 0));
      const finishAtMs = Number(t.finishAtMs || 0);
      const remSec = finishAtMs > 1000000000000
        ? Math.max(0, Math.ceil((finishAtMs - nowMs) / 1000))
        : Math.max(0, rawTimer - elapsedSec);
      const stepTotalSec = Number(t.stepTotalSec || 0);
      const effectiveWall = Number(t.effectiveTotalWallSec || rawTimer);
      let timePct = 100;
      if (remSec > 0) {
        if (stepTotalSec > 0) {
          const denom = Math.max(stepTotalSec, effectiveWall);
          timePct = Math.min(99, Math.max(2, Math.round(((denom - remSec) / denom) * 100)));
        } else {
          timePct = Math.min(99, Math.max(5, Math.round(((effectiveWall - remSec) / Math.max(1, effectiveWall)) * 100)));
        }
      }
      return {
        name: t.name,
        fromLv: t.fromLv,
        toLv: t.toLv,
        lvText: 'Lv.' + t.fromLv + '→' + t.toLv,
        remSec,
        remText: formatPreciseCountdown(remSec, '已完工'),
        done: remSec === 0,
        timePct
      };
    });
    computed.sort((a, b) => a.remSec - b.remSec);
    const busyList = computed.filter((x) => !x.done);
    const target = busyList[0] || computed[0];
    if (!target) return null;
    const activeCount = busyList.length;
    const doneCount = computed.length - activeCount;
    return {
      ...target,
      activeCount,
      doneCount,
      badgeText: target.done ? '已完工' : '即将完工',
      metaText: activeCount > 1
        ? ('共 ' + activeCount + ' 项进行中')
        : (doneCount > 0 ? (doneCount + ' 项已完工 · 点此更新') : '进行中')
    };
  }

  // 1. 优先读取 village-progress 写入的带精确总时长摘要（国际服 / 国服通用）
  if (clean && typeof wx !== 'undefined' && wx.getStorageSync) {
    try {
      const summary = wx.getStorageSync(VILLAGE_SUMMARY_PREFIX + clean);
      if (summary && Array.isArray(summary.timers) && summary.timers.length > 0) {
        const card = buildCardFromTimers(summary.timers, Number(summary.exportTs || 0));
        if (card) return card;
      }
    } catch (e) {}

    // 2. 若仅存了国际服原始 JSON 而尚未生成摘要，直接轻量提取倒计时
    try {
      const raw = wx.getStorageSync(VILLAGE_EXPORT_PREFIX + clean);
      if (raw && typeof raw === 'object') {
        const adapted = adaptVillageJsonToPlayer(raw, { playerTag: norm });
        const list = (adapted && adapted.cnMeta && adapted.cnMeta.activeUpgrades) || [];
        if (list.length > 0) {
          const exportTs = Number(raw.timestamp || 0);
          const elapsedSec = exportTs > 1000000000 ? Math.max(0, nowSec - exportTs) : 0;
          const timers = list.map((u) => ({
            name: u.name,
            fromLv: u.fromLv,
            toLv: u.toLv,
            finishAtMs: u.finishAtMs || 0,
            rawTimer: u.remSec + elapsedSec,
            stepTotalSec: 0
          }));
          const card = buildCardFromTimers(timers, exportTs);
          if (card) return card;
        }
      }
    } catch (e) {}
  }

  // 3. 兜底使用国服适配器的 nextUpgrade（首次导入国服 JSON 尚未进入全村进度页时）
  if (fallbackNextUpgrade && fallbackNextUpgrade.name) {
    const done = !!fallbackNextUpgrade.done;
    const activeCount = Number(fallbackActiveCount || (done ? 0 : 1));
    return {
      name: fallbackNextUpgrade.name,
      fromLv: fallbackNextUpgrade.fromLv,
      toLv: fallbackNextUpgrade.toLv,
      lvText: 'Lv.' + fallbackNextUpgrade.fromLv + '→' + fallbackNextUpgrade.toLv,
      remSec: Number(fallbackNextUpgrade.remSec || 0),
      remText: done ? '已完工' : (fallbackNextUpgrade.remText || '进行中'),
      done,
      timePct: done ? 100 : 35,
      activeCount,
      doneCount: done ? 1 : 0,
      badgeText: done ? '已完工' : '即将完工',
      metaText: activeCount > 1 ? ('共 ' + activeCount + ' 项进行中') : (done ? '点此更新 JSON' : '查看全部工位')
    };
  }
  return null;
}

module.exports = {
  normalizeTag,
  parseRawVillageJson,
  adaptVillageJsonToPlayer,
  parseCraftedDefenses,
  parseHelpers,
  parseCollections,
  getHomeUpgradeCard,
  resolveNameForId,
  formatPreciseCountdown,
  formatShortDuration,
  formatRelativeTime
};
