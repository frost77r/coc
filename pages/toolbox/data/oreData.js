'use strict';
// 官方装备矿石升级数据（源自 ClashKing static_data.json）

const COMMON_COSTS = [{"level":1,"shiny":120,"glowy":0,"starry":0},{"level":2,"shiny":240,"glowy":20,"starry":0},{"level":3,"shiny":400,"glowy":0,"starry":0},{"level":4,"shiny":600,"glowy":0,"starry":0},{"level":5,"shiny":840,"glowy":100,"starry":0},{"level":6,"shiny":1120,"glowy":0,"starry":0},{"level":7,"shiny":1440,"glowy":0,"starry":0},{"level":8,"shiny":1800,"glowy":200,"starry":0},{"level":9,"shiny":1900,"glowy":0,"starry":0},{"level":10,"shiny":2000,"glowy":0,"starry":0},{"level":11,"shiny":2100,"glowy":400,"starry":0},{"level":12,"shiny":2200,"glowy":0,"starry":0},{"level":13,"shiny":2300,"glowy":0,"starry":0},{"level":14,"shiny":2400,"glowy":600,"starry":0},{"level":15,"shiny":2500,"glowy":0,"starry":0},{"level":16,"shiny":2600,"glowy":0,"starry":0},{"level":17,"shiny":2700,"glowy":600,"starry":0},{"level":18,"shiny":0,"glowy":0,"starry":0}];

const EPIC_COSTS = [{"level":1,"shiny":120,"glowy":0,"starry":0},{"level":2,"shiny":240,"glowy":20,"starry":0},{"level":3,"shiny":400,"glowy":0,"starry":0},{"level":4,"shiny":600,"glowy":0,"starry":0},{"level":5,"shiny":840,"glowy":100,"starry":0},{"level":6,"shiny":1120,"glowy":0,"starry":0},{"level":7,"shiny":1440,"glowy":0,"starry":0},{"level":8,"shiny":1800,"glowy":200,"starry":10},{"level":9,"shiny":1900,"glowy":0,"starry":0},{"level":10,"shiny":2000,"glowy":0,"starry":0},{"level":11,"shiny":2100,"glowy":400,"starry":20},{"level":12,"shiny":2200,"glowy":0,"starry":0},{"level":13,"shiny":2300,"glowy":0,"starry":0},{"level":14,"shiny":2400,"glowy":600,"starry":30},{"level":15,"shiny":2500,"glowy":0,"starry":0},{"level":16,"shiny":2600,"glowy":0,"starry":0},{"level":17,"shiny":2700,"glowy":600,"starry":50},{"level":18,"shiny":2800,"glowy":0,"starry":0},{"level":19,"shiny":2900,"glowy":0,"starry":0},{"level":20,"shiny":3000,"glowy":600,"starry":100},{"level":21,"shiny":3100,"glowy":0,"starry":0},{"level":22,"shiny":3200,"glowy":0,"starry":0},{"level":23,"shiny":3300,"glowy":600,"starry":120},{"level":24,"shiny":3400,"glowy":0,"starry":0},{"level":25,"shiny":3500,"glowy":0,"starry":0},{"level":26,"shiny":3600,"glowy":600,"starry":150},{"level":27,"shiny":0,"glowy":0,"starry":0}];

// 传奇装备升级矿石表（满级 33：1->33 总计 79,760 闪亮 / 5,100 发光 / 705 星光）
const LEGENDARY_COSTS = [{"level":1,"shiny":120,"glowy":0,"starry":0},{"level":2,"shiny":240,"glowy":20,"starry":0},{"level":3,"shiny":400,"glowy":0,"starry":0},{"level":4,"shiny":600,"glowy":0,"starry":0},{"level":5,"shiny":840,"glowy":50,"starry":0},{"level":6,"shiny":1120,"glowy":0,"starry":0},{"level":7,"shiny":1440,"glowy":0,"starry":0},{"level":8,"shiny":1800,"glowy":100,"starry":10},{"level":9,"shiny":1900,"glowy":0,"starry":0},{"level":10,"shiny":2000,"glowy":0,"starry":0},{"level":11,"shiny":2100,"glowy":250,"starry":15},{"level":12,"shiny":2200,"glowy":0,"starry":0},{"level":13,"shiny":2300,"glowy":0,"starry":0},{"level":14,"shiny":2400,"glowy":450,"starry":30},{"level":15,"shiny":2500,"glowy":0,"starry":0},{"level":16,"shiny":2600,"glowy":0,"starry":0},{"level":17,"shiny":2700,"glowy":600,"starry":50},{"level":18,"shiny":2800,"glowy":0,"starry":0},{"level":19,"shiny":2900,"glowy":0,"starry":0},{"level":20,"shiny":3000,"glowy":650,"starry":90},{"level":21,"shiny":3100,"glowy":0,"starry":0},{"level":22,"shiny":3200,"glowy":0,"starry":0},{"level":23,"shiny":3300,"glowy":700,"starry":110},{"level":24,"shiny":3400,"glowy":0,"starry":0},{"level":25,"shiny":3500,"glowy":0,"starry":0},{"level":26,"shiny":3600,"glowy":730,"starry":125},{"level":27,"shiny":3700,"glowy":0,"starry":0},{"level":28,"shiny":3800,"glowy":0,"starry":0},{"level":29,"shiny":3900,"glowy":760,"starry":135},{"level":30,"shiny":4000,"glowy":0,"starry":0},{"level":31,"shiny":4100,"glowy":0,"starry":0},{"level":32,"shiny":4200,"glowy":790,"starry":140},{"level":33,"shiny":0,"glowy":0,"starry":0}];

const EQUIPMENT_META = {
  "Barbarian Puppet": {
    "rarity": "common",
    "hero": "Barbarian King",
    "maxLevel": 18
  },
  "Rage Vial": {
    "rarity": "common",
    "hero": "Barbarian King",
    "maxLevel": 18
  },
  "Archer Puppet": {
    "rarity": "common",
    "hero": "Archer Queen",
    "maxLevel": 18
  },
  "Invisibility Vial": {
    "rarity": "common",
    "hero": "Archer Queen",
    "maxLevel": 18
  },
  "Eternal Tome": {
    "rarity": "common",
    "hero": "Grand Warden",
    "maxLevel": 18
  },
  "Life Gem": {
    "rarity": "common",
    "hero": "Grand Warden",
    "maxLevel": 18
  },
  "Seeking Shield": {
    "rarity": "common",
    "hero": "Royal Champion",
    "maxLevel": 18
  },
  "Royal Gem": {
    "rarity": "common",
    "hero": "Royal Champion",
    "maxLevel": 18
  },
  "Earthquake Boots": {
    "rarity": "common",
    "hero": "Barbarian King",
    "maxLevel": 18
  },
  "Hog Rider Puppet": {
    "rarity": "common",
    "hero": "Royal Champion",
    "maxLevel": 18
  },
  "Giant Gauntlet": {
    "rarity": "epic",
    "hero": "Barbarian King",
    "maxLevel": 27
  },
  "Vampstache": {
    "rarity": "common",
    "hero": "Barbarian King",
    "maxLevel": 18
  },
  "Haste Vial": {
    "rarity": "common",
    "hero": "Royal Champion",
    "maxLevel": 18
  },
  "Rocket Spear": {
    "rarity": "epic",
    "hero": "Royal Champion",
    "maxLevel": 27
  },
  "Spiky Ball": {
    "rarity": "epic",
    "hero": "Barbarian King",
    "maxLevel": 27
  },
  "Frozen Arrow": {
    "rarity": "epic",
    "hero": "Archer Queen",
    "maxLevel": 27
  },
  "Monolith Arrow": {
    "rarity": "epic",
    "hero": "Archer Queen",
    "maxLevel": 27
  },
  "Giant Arrow": {
    "rarity": "common",
    "hero": "Archer Queen",
    "maxLevel": 18
  },
  "Heroic Torch": {
    "rarity": "epic",
    "hero": "Grand Warden",
    "maxLevel": 27
  },
  "Healer Puppet": {
    "rarity": "common",
    "hero": "Archer Queen",
    "maxLevel": 18
  },
  "Fireball": {
    "rarity": "epic",
    "hero": "Grand Warden",
    "maxLevel": 27
  },
  "Rage Gem": {
    "rarity": "common",
    "hero": "Grand Warden",
    "maxLevel": 18
  },
  "Snake Bracelet": {
    "rarity": "epic",
    "hero": "Barbarian King",
    "maxLevel": 27
  },
  "Healing Tome": {
    "rarity": "common",
    "hero": "Grand Warden",
    "maxLevel": 18
  },
  "Dark Crown": {
    "rarity": "epic",
    "hero": "Minion Prince",
    "maxLevel": 27
  },
  "Magic Mirror": {
    "rarity": "epic",
    "hero": "Archer Queen",
    "maxLevel": 27
  },
  "Electro Boots": {
    "rarity": "epic",
    "hero": "Royal Champion",
    "maxLevel": 27
  },
  "Lavaloon Puppet": {
    "rarity": "epic",
    "hero": "Grand Warden",
    "maxLevel": 27
  },
  "Henchmen Puppet": {
    "rarity": "common",
    "hero": "Minion Prince",
    "maxLevel": 18
  },
  "Dark Orb": {
    "rarity": "common",
    "hero": "Minion Prince",
    "maxLevel": 18
  },
  "Metal Pants": {
    "rarity": "common",
    "hero": "Minion Prince",
    "maxLevel": 18
  },
  "Noble Iron": {
    "rarity": "common",
    "hero": "Minion Prince",
    "maxLevel": 18
  },
  "Action Figure": {
    "rarity": "epic",
    "hero": "Archer Queen",
    "maxLevel": 27
  },
  "Meteor Staff": {
    "rarity": "epic",
    "hero": "Minion Prince",
    "maxLevel": 27
  },
  "Frost Flake": {
    "rarity": "epic",
    "hero": "Royal Champion",
    "maxLevel": 27
  },
  "Stick Horse": {
    "rarity": "epic",
    "hero": "Barbarian King",
    "maxLevel": 27
  },
  "Fire Heart": {
    "rarity": "common",
    "hero": "Dragon Duke",
    "maxLevel": 18
  },
  "Rocket Backpack": {
    "rarity": "epic",
    "hero": "Dragon Duke",
    "maxLevel": 27
  },
  "Stun Blaster": {
    "rarity": "common",
    "hero": "Dragon Duke",
    "maxLevel": 18
  },
  "Flame Blower": {
    "rarity": "common",
    "hero": "Dragon Duke",
    "maxLevel": 18
  },
  "Electro Fangs": {
    "rarity": "common",
    "hero": "Dragon Duke",
    "maxLevel": 18
  },
  "Revenge Deck": {
    "rarity": "epic",
    "hero": "Dragon Duke",
    "maxLevel": 27
  },
  "Portal Pendant": {
    "rarity": "epic",
    "hero": "Minion Prince",
    "maxLevel": 27
  },
  "Blizzard Axe": {
    "rarity": "legendary",
    "hero": "Barbarian King",
    "maxLevel": 33
  }
};

// 每日胜利之星矿石收益档位（按高到低常见联赛段位）
const STAR_BONUS_PRESETS = [
  { key: 'legend', label: '传奇联赛', shiny: 1000, glowy: 54, starry: 2 },
  { key: 'titan1', label: '泰坦 I / 雷龙高段', shiny: 925, glowy: 50, starry: 1 },
  { key: 'titan2', label: '泰坦 II-III', shiny: 825, glowy: 44, starry: 1 },
  { key: 'champion', label: '冠军联赛', shiny: 700, glowy: 38, starry: 0 },
  { key: 'master', label: '大师联赛', shiny: 550, glowy: 30, starry: 0 },
  { key: 'crystal', label: '水晶及以下', shiny: 400, glowy: 22, starry: 0 }
];

// 部落战矿石日均收益预设（按18-19本对手双胜/常规胜率折算）
const WAR_FREQ_PRESETS = [
  { key: 'always', label: '连开部落战（日均）', shiny: 850, glowy: 32, starry: 5 },
  { key: 'twice', label: '每周约 2 场', shiny: 520, glowy: 20, starry: 3 },
  { key: 'once', label: '每周约 1 场', shiny: 260, glowy: 10, starry: 1.5 },
  { key: 'none', label: '不打部落战', shiny: 0, glowy: 0, starry: 0 }
];

function getEquipmentMeta(name, apiMaxLevel) {
  if (EQUIPMENT_META[name]) return EQUIPMENT_META[name];
  const maxLv = Number(apiMaxLevel || 0);
  if (maxLv > 27) return { rarity: 'legendary', hero: '', maxLevel: maxLv || 33 };
  if (maxLv > 18) return { rarity: 'epic', hero: '', maxLevel: maxLv || 27 };
  return { rarity: 'common', hero: '', maxLevel: maxLv || 18 };
}

function calcUpgradeOre(rarity, fromLevel, toLevel) {
  const from = Math.max(1, Number(fromLevel) || 1);
  const to = Math.max(from, Number(toLevel) || from);
  const table = rarity === 'legendary' ? LEGENDARY_COSTS : (rarity === 'epic' ? EPIC_COSTS : COMMON_COSTS);
  let shiny = 0, glowy = 0, starry = 0;
  for (let lv = from; lv < to; lv++) {
    const row = table[lv - 1];
    if (!row) break;
    shiny += row.shiny;
    glowy += row.glowy;
    starry += row.starry;
  }
  return { shiny, glowy, starry };
}

module.exports = {
  COMMON_COSTS,
  EPIC_COSTS,
  LEGENDARY_COSTS,
  EQUIPMENT_META,
  STAR_BONUS_PRESETS,
  WAR_FREQ_PRESETS,
  getEquipmentMeta,
  calcUpgradeOre
};
