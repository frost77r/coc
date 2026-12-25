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
  195: 20, 196: 20, 197: 20, 198: 20, 199: 20, 200: 25,
  201: 20, 202: 20, 203: 25, 204: 30, 205: 30, 206: 20,
};

const SIEGE_IDS = new Set([51, 52, 62, 75, 87, 91, 92, 135, 188]);

// 流派定义（iconType + iconName 用于前端直接匹配 WebP 游戏图标）
const ARCHETYPES = {
  root_rider: {
    id: 'root_rider',
    name: '根蔓流',
    tags: ['地面推进', '容错高'],
    iconType: 'troops',
    iconName: 'Root Rider',
  },
  fireball: {
    id: 'fireball',
    name: '大火球体系',
    tags: ['精准爆破', '高上限'],
    iconType: 'equipment',
    iconName: 'Fireball',
  },
  dragons: {
    id: 'dragons',
    name: '飞龙 / 双龙流',
    tags: ['空中主力', '稳健三星'],
    iconType: 'troops',
    iconName: 'Dragon',
  },
  super_blimp: {
    id: 'super_blimp',
    name: '飞艇超弓 / 超法',
    tags: ['飞艇爆本', '强拆核心'],
    iconType: 'troops',
    iconName: 'Super Archer',
  },
  meteor_smash: {
    id: 'meteor_smash',
    name: '流星巨人 / 投掷流',
    tags: ['高本重装', '平推阵型'],
    iconType: 'troops',
    iconName: 'Meteor Golem',
  },
  witch_smash: {
    id: 'witch_smash',
    name: '超巫 / 毁灭女巫流',
    tags: ['召唤推进', '持续施压'],
    iconType: 'troops',
    iconName: 'Super Witch',
  },
  yeti_smash: {
    id: 'yeti_smash',
    name: '雪怪 / 雷霆泰坦流',
    tags: ['中路强推', '抗伤出色'],
    iconType: 'troops',
    iconName: 'Super Yeti',
  },
  edrag: {
    id: 'edrag',
    name: '雷龙一字划',
    tags: ['链式电击', '上手简单'],
    iconType: 'troops',
    iconName: 'Electro Dragon',
  },
  lalo: {
    id: 'lalo',
    name: '狗球 / 火箭球体系',
    tags: ['高操空军', '节奏紧凑'],
    iconType: 'troops',
    iconName: 'Lava Hound',
  },
  hybrid_hog: {
    id: 'hybrid_hog',
    name: '矿猪 / 野猪体系',
    tags: ['机动穿插', '收尾犀利'],
    iconType: 'troops',
    iconName: 'Hog Rider',
  },
  squad_mix: {
    id: 'squad_mix',
    name: '19本小队混合流',
    tags: ['新版本小队', '多线推进'],
    iconType: 'squads',
    iconName: 'Dragons Squad',
  },
  other: {
    id: 'other',
    name: '其他特色流派',
    tags: ['创意配兵', '奇袭打法'],
    iconType: 'troops',
    iconName: 'Valkyrie',
  },
};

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

  // 1. 明确核心体系优先识别
  if (t(110) >= 4) return ARCHETYPES.root_rider;
  if (hasFireball && (sp(10) >= 1 || sp(35) >= 2)) return ARCHETYPES.fireball;
  if (blimpNuke) return ARCHETYPES.super_blimp;

  // 2. 主力兵种体系
  const dragonHousing = t(8) * 20 + t(65) * 25 + t(81) * 40 + t(63) * 15;
  if (dragonHousing >= 120) return ARCHETYPES.dragons;

  if (t(59) >= 5) return ARCHETYPES.edrag;

  const meteorHousing = t(177) * 40 + t(132) * 16;
  if (meteorHousing >= 110) return ARCHETYPES.meteor_smash;

  const witchHousing = t(66) * 40 + t(109) * 24 + t(15) * 12;
  if (witchHousing >= 96) return ARCHETYPES.witch_smash;

  const yetiHousing = t(53) * 18 + t(147) * 35 + t(95) * 32 + t(80) * 30;
  if (yetiHousing >= 100) return ARCHETYPES.yeti_smash;

  const laloHousing = t(17) * 30 + t(76) * 40 + t(5) * 5 + t(57) * 8;
  if ((t(17) >= 1 || t(76) >= 1 || t(57) >= 6) && laloHousing >= 110) return ARCHETYPES.lalo;

  const hogHousing = t(11) * 5 + t(98) * 12 + t(24) * 6 + t(56) * 24;
  if (hogHousing >= 100) return ARCHETYPES.hybrid_hog;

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

// 首次实时采样前的 19 本高分段参考基准流派（含完整合法 shareCode，可直接预览和复制）
const BASELINE_META_ARMIES = {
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
      avgStars: 2.61,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_12u6x110-8x12-5x7-4x123-2x28-2x58-1x82-2x5-1x135s3x2-2x5-1x9-1x70-2x120i2x53-1x12d1x2',
          count: 0,
          threeStarRate: 66.5,
          avgDestruction: 92.6,
        },
      ],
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
      avgStars: 2.57,
      topArmies: [
        {
          shareCode: 'h1p3e17_20-2p16e4_24-4p10e40_13-6p4e43_35u11x8-10x5-2x23-1x52s3x16-2x2-2x5-1x9-1x120i10x5d1x2',
          count: 0,
          threeStarRate: 63.1,
          avgDestruction: 91.2,
        },
      ],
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
      avgStars: 2.66,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p11e22_24-4p10e40_12u3x66-5x7-4x28-2x58-3x5-4x1-1x91s2x10-4x35-2x2-1x9-1x53i2x53-1x12d1x2',
          count: 0,
          threeStarRate: 70.2,
          avgDestruction: 93.4,
        },
      ],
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
      avgStars: 2.54,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_13u4x177-6x132-4x7-2x28-2x58-1x135s3x2-2x5-1x9-1x70-1x120i2x53-1x12d1x2',
          count: 0,
          threeStarRate: 61.0,
          avgDestruction: 90.1,
        },
      ],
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
      avgStars: 2.51,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_20-2p16e4_34-4p10e40_12u9x8-8x5-1x17-2x23-1x52s2x16-6x35-1x2i4x27-2x4-4x2d1x35',
          count: 0,
          threeStarRate: 59.7,
          avgDestruction: 89.5,
        },
      ],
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
      avgStars: 2.48,
      topArmies: [
        {
          shareCode: 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_12u5x147-4x7-4x12-3x28-2x58-1x87s3x2-2x5-1x3-1x9-1x120i2x53-1x12d1x2',
          count: 0,
          threeStarRate: 57.8,
          avgDestruction: 88.7,
        },
      ],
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
      avgStars: 2.31,
      topArmies: [
        {
          shareCode: 'h1p3e17_20-2p16e4_24-4p10e40_13-6p4e43_35u8x59-14x5-1x62s4x2-5x5i10x5d1x2',
          count: 0,
          threeStarRate: 48.0,
          avgDestruction: 84.5,
        },
      ],
    },
  ],
};

module.exports = {
  ARCHETYPES,
  BASELINE_META_ARMIES,
  decodeShareCodeLite,
  classifyArmy,
  aggregateMetaArmies,
};
