'use strict';

/**
 * 传奇杯热门流派聚类引擎
 * 解析 Clash of Clans armyShareCode（h/u/s/i/d），按体系特征与主力人口归类，
 * 统计各流派的出场率、三星率、平均摧毁率及 Top 3 高频实战代表配兵。
 */

// 常见主兵单位人口权重（用于主力兵种占比识别）
const HOUSING_SPACE = {
  0: 1,   // Barbarian
  1: 1,   // Archer
  2: 1,   // Goblin
  3: 5,   // Giant
  4: 2,   // Wall Breaker
  5: 5,   // Balloon
  6: 4,   // Wizard
  7: 14,  // Healer
  8: 20,  // Dragon
  9: 25,  // P.E.K.K.A
  10: 2,  // Minion
  11: 5,  // Hog Rider
  12: 8,  // Valkyrie
  13: 30, // Golem
  15: 12, // Witch
  17: 30, // Lava Hound
  22: 6,  // Bowler
  23: 10, // Baby Dragon
  24: 6,  // Miner
  26: 5,  // Super Barbarian
  27: 12, // Super Archer
  28: 8,  // Super Wall Breaker
  29: 10, // Super Giant
  53: 18, // Yeti
  55: 3,  // Sneaky Goblin
  56: 24, // Super Miner
  57: 8,  // Rocket Balloon
  58: 15, // Ice Golem
  59: 30, // Electro Dragon
  63: 15, // Inferno Dragon
  64: 20, // Super Valkyrie
  65: 25, // Dragon Rider
  66: 40, // Super Witch
  76: 40, // Ice Hound
  80: 30, // Super Bowler
  81: 40, // Super Dragon
  82: 6,  // Headhunter
  83: 10, // Super Wizard
  84: 12, // Super Minion
  95: 32, // Electro Titan
  97: 20, // Apprentice Warden
  98: 12, // Super Hog Rider
  109: 24, // Ruin Witch
  110: 20, // Root Rider
  123: 16, // Druid
  132: 16, // Thrower
  147: 35, // Super Yeti
  150: 18, // Furnace
  177: 40, // Meteor Golem
  // TH19 Squads
  195: 20, 196: 20, 197: 20, 198: 20, 199: 20, 200: 40,
  201: 20, 202: 20, 203: 28, 204: 50, 205: 60, 206: 20,
};

const SIEGE_IDS = new Set([51, 52, 62, 75, 87, 91, 92, 135, 188]);

// 流派定义（采用部落冲突中文玩家通行叫法；iconType + iconName 对应 WebP 游戏图标）
const ARCHETYPES = {
  balloon_squad: {
    id: 'balloon_squad',
    name: '气球小队流',
    tags: ['暴力空军', '陷阱减伤'],
    iconType: 'squads',
    iconName: 'Balloon Squad',
  },
  pekka_titan_squad: {
    id: 'pekka_titan_squad',
    name: '皮卡泰坦流',
    tags: ['地面平推', '集火爆发'],
    iconType: 'squads',
    iconName: 'P.E.K.K.A Titan Squad',
  },
  dragons_squad: {
    id: 'dragons_squad',
    name: '飞龙小队流',
    tags: ['空军平推', '护盾开场'],
    iconType: 'squads',
    iconName: 'Dragons Squad',
  },
  golem_witch_squad: {
    id: 'golem_witch_squad',
    name: '石巫小队流',
    tags: ['召唤推进', '稳健平推'],
    iconType: 'squads',
    iconName: 'Golem Witch Squad',
  },
  root_rider: {
    id: 'root_rider',
    name: '根蔓骑士流',
    tags: ['地面平推', '容错率高'],
    iconType: 'troops',
    iconName: 'Root Rider',
  },
  fireball_rl: {
    id: 'fireball_rl',
    name: '火球火箭球',
    tags: ['火球前戏', '精准拆阵'],
    iconType: 'troops',
    iconName: 'Rocket Balloon',
  },
  fireball: {
    id: 'fireball',
    name: '天咏火球流',
    tags: ['火球前戏', '操作上限高'],
    iconType: 'equipment',
    iconName: 'Fireball',
  },
  super_blimp: {
    id: 'super_blimp',
    name: '飞艇超弓超法',
    tags: ['飞艇爆本', '强拆核心'],
    iconType: 'troops',
    iconName: 'Super Archer',
  },
  dragons: {
    id: 'dragons',
    name: '飞龙流',
    tags: ['空军主力', '稳健三星'],
    iconType: 'troops',
    iconName: 'Dragon',
  },
  super_bowler: {
    id: 'super_bowler',
    name: '超蓝流',
    tags: ['远距穿透', '地面强推'],
    iconType: 'troops',
    iconName: 'Super Bowler',
  },
  thrower: {
    id: 'thrower',
    name: '巨矛投手流',
    tags: ['超远输出', '高本主力'],
    iconType: 'troops',
    iconName: 'Thrower',
  },
  meteor_golem: {
    id: 'meteor_golem',
    name: '陨石戈仑流',
    tags: ['高本重装', '强力抗伤'],
    iconType: 'troops',
    iconName: 'Meteor Golem',
  },
  witch_smash: {
    id: 'witch_smash',
    name: '超巫流',
    tags: ['召唤推进', '持续施压'],
    iconType: 'troops',
    iconName: 'Super Witch',
  },
  yeti_smash: {
    id: 'yeti_smash',
    name: '雪怪泰坦流',
    tags: ['中路强推', '抗伤出色'],
    iconType: 'troops',
    iconName: 'Super Yeti',
  },
  edrag: {
    id: 'edrag',
    name: '雷龙流',
    tags: ['链式电击', '上手简单'],
    iconType: 'troops',
    iconName: 'Electro Dragon',
  },
  lalo: {
    id: 'lalo',
    name: '狗球流',
    tags: ['高操空军', '节奏紧凑'],
    iconType: 'troops',
    iconName: 'Lava Hound',
  },
  hybrid_hog: {
    id: 'hybrid_hog',
    name: '矿猪流',
    tags: ['机动穿插', '快速收尾'],
    iconType: 'troops',
    iconName: 'Hog Rider',
  },
  squad_mix: {
    id: 'squad_mix',
    name: '混编小队流',
    tags: ['多小队配合', '灵活多变'],
    iconType: 'squads',
    iconName: 'Dragons Squad',
  },
  other: {
    id: 'other',
    name: '其他流派',
    tags: ['个性配兵', '奇袭打法'],
    iconType: 'troops',
    iconName: 'Valkyrie',
  },
};

// 兼容旧版快照 ID 映射（防止重启前旧快照出现过时或生硬名称）
const LEGACY_DISPLAY_MAP = {
  meteor_smash: { name: '巨矛投手流', tags: ['超远输出', '高本主力'], iconType: 'troops', iconName: 'Thrower' },
};

function getArchetypeDisplay(id) {
  if (ARCHETYPES[id]) return ARCHETYPES[id];
  if (LEGACY_DISPLAY_MAP[id]) return LEGACY_DISPLAY_MAP[id];
  return null;
}

function parsePairs(sectionStr) {
  const map = {};
  if (!sectionStr) return map;
  const parts = String(sectionStr).split('-');
  for (const part of parts) {
    if (!part) continue;
    const idx = part.indexOf('x');
    if (idx <= 0) continue;
    const count = parseInt(part.slice(0, idx), 10);
    const id = parseInt(part.slice(idx + 1), 10);
    if (Number.isFinite(count) && count > 0 && Number.isFinite(id)) {
      map[id] = (map[id] || 0) + count;
    }
  }
  return map;
}

function parseEquipIds(heroSectionStr) {
  const set = new Set();
  if (!heroSectionStr) return set;
  const parts = String(heroSectionStr).split('-');
  for (const part of parts) {
    const m = part.match(/e([\d_]+)/);
    if (!m) continue;
    for (const raw of m[1].split('_')) {
      const id = parseInt(raw, 10);
      if (Number.isFinite(id)) set.add(id);
    }
  }
  return set;
}

function decodeShareCodeLite(code) {
  if (!code || typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  // 支持直接传入 shareCode 或完整 https://link.clashofclans.com/?action=CopyArmy&army=...
  let raw = trimmed;
  const m = trimmed.match(/[?&]army=([^&\s]+)/i);
  if (m && m[1]) raw = decodeURIComponent(m[1]);

  const sections = {};
  const re = /([hidus])([^hidus]*)/g;
  let match;
  while ((match = re.exec(raw)) !== null) {
    const k = match[1];
    sections[k] = (sections[k] ? sections[k] + '-' : '') + (match[2] || '');
  }

  const troops = parsePairs(sections.u);
  const spells = parsePairs(sections.s);
  const ccTroops = parsePairs(sections.i);
  const ccSpells = parsePairs(sections.d);
  const equipIds = parseEquipIds(sections.h);

  let mainHousing = 0;
  for (const [idStr, cnt] of Object.entries(troops)) {
    const id = Number(idStr);
    if (SIEGE_IDS.has(id)) continue;
    mainHousing += (HOUSING_SPACE[id] || 6) * cnt;
  }

  return {
    rawCode: raw,
    troops,
    spells,
    ccTroops,
    ccSpells,
    equipIds,
    mainHousing,
  };
}

function classifyArmy(decoded) {
  if (!decoded || decoded.mainHousing < 120) return null;
  const { troops, spells, ccTroops, equipIds } = decoded;
  const t = (id) => Number(troops[id] || 0);
  const cc = (id) => Number(ccTroops[id] || 0);
  const sp = (id) => Number(spells[id] || 0);

  const hasFireball = equipIds.has(22); // Fireball
  const hasBlimp = t(52) > 0 || cc(52) > 0;
  const blimpNuke = hasBlimp && ((cc(27) >= 2 || cc(83) >= 2 || cc(147) >= 1) && (sp(35) >= 3 || sp(16) >= 1));

  // 1. 明确核心体系与 19 本主力小队优先识别
  if (t(110) >= 4) return ARCHETYPES.root_rider;
  if (hasFireball && t(57) >= 5) return ARCHETYPES.fireball_rl;
  if (hasFireball && (sp(10) >= 1 || sp(35) >= 2)) return ARCHETYPES.fireball;
  if (blimpNuke) return ARCHETYPES.super_blimp;

  // 2. 19 本高占比主力小队细分（避免全部挤进同一混合桶）
  if (t(199) >= 5) return ARCHETYPES.balloon_squad;
  if (t(204) >= 2) return ARCHETYPES.pekka_titan_squad;
  if (t(205) >= 2) return ARCHETYPES.dragons_squad;
  if (t(200) >= 2) return ARCHETYPES.golem_witch_squad;

  // 3. 常规与超级兵种主力体系
  const dragonHousing = t(8) * 20 + t(65) * 25 + t(81) * 40 + t(63) * 15;
  if (dragonHousing >= 120) return ARCHETYPES.dragons;

  if (t(59) >= 5) return ARCHETYPES.edrag;

  if (t(80) >= 3) return ARCHETYPES.super_bowler;
  if (t(132) >= 4) return ARCHETYPES.thrower;
  if (t(177) >= 2) return ARCHETYPES.meteor_golem;

  const witchHousing = t(66) * 40 + t(109) * 24 + t(15) * 12;
  if (witchHousing >= 96) return ARCHETYPES.witch_smash;

  const yetiHousing = t(53) * 18 + t(147) * 35 + t(95) * 32;
  if (yetiHousing >= 100) return ARCHETYPES.yeti_smash;

  const laloHousing = t(17) * 30 + t(76) * 40 + t(5) * 5 + t(57) * 8;
  if ((t(17) >= 1 || t(76) >= 1 || t(57) >= 6) && laloHousing >= 110) return ARCHETYPES.lalo;

  const hogHousing = t(11) * 5 + t(98) * 12 + t(24) * 6 + t(56) * 24
    + t(201) * 20 + t(202) * 20
    + cc(11) * 5 + cc(98) * 12 + cc(24) * 6;
  if (hogHousing >= 90) return ARCHETYPES.hybrid_hog;

  let squadHousing = 0;
  for (let id = 195; id <= 206; id++) squadHousing += t(id) * (HOUSING_SPACE[id] || 20);
  if (squadHousing >= 100) return ARCHETYPES.squad_mix;

  if (hasFireball) return ARCHETYPES.fireball;

  return ARCHETYPES.other;
}

/**
 * 将配兵规范化为聚类指纹（用于聚合 Top 3 代表配兵，忽略援兵微小波动）
 */
function buildVariantSignature(decoded) {
  const topTroops = Object.entries(decoded.troops)
    .filter(([id]) => !SIEGE_IDS.has(Number(id)))
    .map(([id, cnt]) => ({ id: Number(id), cnt, space: (HOUSING_SPACE[Number(id)] || 6) * cnt }))
    .sort((a, b) => b.space - a.space)
    .slice(0, 4)
    .map((x) => `${x.id}:${Math.round(x.cnt / 2) * 2}`)
    .join(',');
  const topSpells = Object.entries(decoded.spells)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id, cnt]) => `${id}:${cnt}`)
    .join(',');
  return `${topTroops}|${topSpells}`;
}

/**
 * 聚合一组传奇杯有效进攻记录为热门流派榜
 * @param {Array<{shareCode:string, stars:number, destructionPercentage:number, battleKey?:string}>} battles
 */
function aggregateMetaArmies(battles) {
  const list = Array.isArray(battles) ? battles : [];
  const seenKeys = new Set();
  const groups = new Map();
  let totalValid = 0;

  for (const b of list) {
    if (!b || !b.shareCode) continue;
    if (b.battleKey) {
      if (seenKeys.has(b.battleKey)) continue;
      seenKeys.add(b.battleKey);
    }
    const decoded = decodeShareCodeLite(b.shareCode);
    const arch = classifyArmy(decoded);
    if (!arch) continue;

    const stars = Math.min(3, Math.max(0, Number(b.stars) || 0));
    const destruction = Math.min(100, Math.max(0, Number(b.destructionPercentage) || 0));
    totalValid += 1;

    let grp = groups.get(arch.id);
    if (!grp) {
      grp = {
        ...arch,
        count: 0,
        threeStars: 0,
        totalStars: 0,
        totalDestruction: 0,
        variants: new Map(),
      };
      groups.set(arch.id, grp);
    }
    grp.count += 1;
    if (stars >= 3) grp.threeStars += 1;
    grp.totalStars += stars;
    grp.totalDestruction += destruction;

    const sig = buildVariantSignature(decoded);
    let variant = grp.variants.get(sig);
    if (!variant) {
      variant = {
        count: 0,
        threeStars: 0,
        totalDestruction: 0,
        bestStars: -1,
        bestDestruction: -1,
        shareCode: decoded.rawCode,
      };
      grp.variants.set(sig, variant);
    }
    variant.count += 1;
    if (stars >= 3) variant.threeStars += 1;
    variant.totalDestruction += destruction;
    if (stars > variant.bestStars || (stars === variant.bestStars && destruction > variant.bestDestruction)) {
      variant.bestStars = stars;
      variant.bestDestruction = destruction;
      variant.shareCode = decoded.rawCode;
    }
  }

  const rankings = [];
  for (const grp of groups.values()) {
    const usageRate = totalValid > 0 ? Number(((grp.count / totalValid) * 100).toFixed(1)) : 0;
    const threeStarRate = grp.count > 0 ? Number(((grp.threeStars / grp.count) * 100).toFixed(1)) : 0;
    const avgDestruction = grp.count > 0 ? Number((grp.totalDestruction / grp.count).toFixed(1)) : 0;
    const avgStars = grp.count > 0 ? Number((grp.totalStars / grp.count).toFixed(2)) : 0;

    const topArmies = Array.from(grp.variants.values())
      .sort((a, b) => (b.count - a.count) || (b.threeStars - a.threeStars))
      .slice(0, 3)
      .map((v) => ({
        shareCode: v.shareCode,
        count: v.count,
        threeStarRate: v.count > 0 ? Number(((v.threeStars / v.count) * 100).toFixed(1)) : 0,
        avgDestruction: v.count > 0 ? Number((v.totalDestruction / v.count).toFixed(1)) : 0,
      }));

    rankings.push({
      id: grp.id,
      name: grp.name,
      tags: grp.tags,
      iconType: grp.iconType,
      iconName: grp.iconName,
      count: grp.count,
      usageRate,
      threeStarRate,
      avgDestruction,
      avgStars,
      topArmies,
    });
  }

  rankings.sort((a, b) => (b.count - a.count) || (b.threeStarRate - a.threeStarRate));
  rankings.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return {
    totalBattles: totalValid,
    rankings,
  };
}

module.exports = {
  ARCHETYPES,
  getArchetypeDisplay,
  decodeShareCodeLite,
  classifyArmy,
  aggregateMetaArmies,
};
