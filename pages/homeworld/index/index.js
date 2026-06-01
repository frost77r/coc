const cache = require('../../../utils/cache');
const { translateItemName, formatNumber } = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');
const iconCacheService = require('../../../utils/iconCacheService');

// 完整装备目录（完整槽位，不因账号缺少而缺失）
const HERO_EQUIPMENT_CATALOG = {
  'Barbarian King': [
    'Barbarian Puppet',
    'Rage Vial',
    'Earthquake Boots',
    'Vampstache',
    'Giant Gauntlet',
    'Spiky Ball',
    'Snake Bracelet',
    'Stick Horse'
  ],
  'Archer Queen': [
    'Archer Puppet',
    'Invisibility Vial',
    'Giant Arrow',
    'Healer Puppet',
    'Frozen Arrow',
    'Magic Mirror',
    'Action Figure'
  ],
  'Grand Warden': [
    'Eternal Tome',
    'Life Gem',
    'Healing Tome',
    'Rage Gem',
    'Fireball',
    'Heroic Torch',
    'Lavaloon Puppet'
  ],
  'Royal Champion': [
    'Seeking Shield',
    'Royal Gem',
    'Hog Rider Puppet',
    'Haste Vial',
    'Rocket Spear',
    'Electro Boots',
    'Frost Flake'
  ],
  'Minion Prince': [
    'Henchmen Puppet',
    'Dark Orb',
    'Metal Pants',
    'Noble Iron',
    'Meteor Staff',
    'Dark Crown'
  ],
  'Dragon Duke': [
    'Fire Heart',
    'Stun Blaster',
    'Flame Blower',
    'Rocket Backpack',
    'Electro Fangs'
  ]
};

// 英雄装备归属映射
const HERO_EQUIPMENT_OWNER_MAP = {
  // Barbarian King
  'Barbarian Puppet': 'Barbarian King',
  'Rage Vial': 'Barbarian King',
  'Earthquake Boots': 'Barbarian King',
  'Vampstache': 'Barbarian King',
  'Giant Gauntlet': 'Barbarian King',
  'Spiky Ball': 'Barbarian King',
  'Snake Bracelet': 'Barbarian King',
  'Stick Horse': 'Barbarian King',

  // Archer Queen
  'Archer Puppet': 'Archer Queen',
  'Invisibility Vial': 'Archer Queen',
  'Giant Arrow': 'Archer Queen',
  'Healer Puppet': 'Archer Queen',
  'Frozen Arrow': 'Archer Queen',
  'Magic Mirror': 'Archer Queen',
  'Action Figure': 'Archer Queen',
  'Frost Flake': 'Archer Queen',

  // Grand Warden
  'Eternal Tome': 'Grand Warden',
  'Life Gem': 'Grand Warden',
  'Healing Tome': 'Grand Warden',
  'Rage Gem': 'Grand Warden',
  'Fireball': 'Grand Warden',
  'Heroic Torch': 'Grand Warden',
  'Lavaloon Puppet': 'Grand Warden',

  // Royal Champion
  'Seeking Shield': 'Royal Champion',
  'Royal Gem': 'Royal Champion',
  'Hog Rider Puppet': 'Royal Champion',
  'Haste Vial': 'Royal Champion',
  'Rocket Spear': 'Royal Champion',
  'Electro Boots': 'Royal Champion',

  // Minion Prince
  'Henchmen Puppet': 'Minion Prince',
  'Dark Orb': 'Minion Prince',
  'Metal Pants': 'Minion Prince',
  'Noble Iron': 'Minion Prince',
  'Meteor Staff': 'Minion Prince',
  'Dark Crown': 'Minion Prince',

  // Dragon Duke
  'Fire Heart': 'Dragon Duke',
  'Stun Blaster': 'Dragon Duke',
  'Flame Blower': 'Dragon Duke',
  'Rocket Backpack': 'Dragon Duke',
  'Electro Fangs': 'Dragon Duke'
};

// 英雄排序
const HERO_ORDER = [
  'Barbarian King',
  'Archer Queen',
  'Grand Warden',
  'Royal Champion',
  'Minion Prince',
  'Dragon Duke'
];

function isMaxed(item) {
  return item.level >= item.maxLevel;
}

function normalizeUnit(unit, type) {
  const name = unit.name || '';
  const nameCn = translateItemName(name);
  const level = Number(unit.level || 0);
  const maxLevel = Number(unit.maxLevel || 0);
  const isMax = level >= maxLevel && maxLevel > 0;
  const diff = Math.max(0, maxLevel - level);

  let shortName = nameCn.substring(0, 2);
  if (type === 'hero') shortName = nameCn.substring(0, 1);

  return {
    name,
    nameCn,
    shortName,
    level,
    maxLevel,
    isMax,
    diff,
    iconUrl: iconService.getIconByType(type, name),
    type
  };
}

// 获取英雄已佩戴装备集合
function getEquippedEquipmentSet(player) {
  const set = {};
  (player.heroes || []).forEach(hero => {
    const heroName = hero.name;
    (hero.equipment || []).forEach(eq => {
      if (!eq || !eq.name) return;
      set[heroName + '::' + eq.name] = true;
    });
  });
  return set;
}

// 构建英雄装备组合数据（以完整装备目录为准，缺装备也占槽位）
function buildHeroEquipmentGroups(player) {
  const homeHeroes = (player.heroes || [])
    .filter(h => h.village === 'home' || !h.village);

  const ownedEquipmentList = (player.heroEquipment || [])
    .filter(eq => eq.village === 'home' || !eq.village);

  const ownedEquipmentMap = {};
  ownedEquipmentList.forEach(eq => {
    if (eq && eq.name) ownedEquipmentMap[eq.name] = eq;
  });

  const equippedSet = getEquippedEquipmentSet(player);

  const sortedHeroes = homeHeroes.slice().sort((a, b) => {
    const ai = HERO_ORDER.indexOf(a.name);
    const bi = HERO_ORDER.indexOf(b.name);
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });

  const heroCards = sortedHeroes.map(hero => {
    const heroUnit = normalizeUnit(hero, 'hero');
    const catalogNames = HERO_EQUIPMENT_CATALOG[hero.name] || [];

    const equipmentList = catalogNames.map(name => {
      const owned = ownedEquipmentMap[name];
      const base = owned || {
        name,
        level: 0,
        maxLevel: 0,
        village: 'home'
      };

      const normalized = normalizeUnit(base, 'equipment');

      normalized.ownerHeroName = hero.name;
      normalized.isOwned = !!owned;
      normalized.isMissing = !owned;
      normalized.isEquipped = !!equippedSet[hero.name + '::' + name];

      if (!owned) {
        normalized.level = 0;
        normalized.maxLevel = 0;
        normalized.isMax = false;
        normalized.diff = 0;
        normalized.levelText = '未解锁';
      } else {
        normalized.levelText = String(normalized.level);
      }

      return normalized;
    });

    const ownedCount = equipmentList.filter(eq => eq.isOwned).length;
    const maxEquipmentCount = equipmentList.filter(eq => eq.isOwned && eq.isMax).length;

    return {
      ...heroUnit,
      equipmentList,
      equipmentProgressText: ownedCount > 0
        ? `${maxEquipmentCount}/${ownedCount} 满级`
        : '暂无装备',
      ownedEquipmentCount: ownedCount,
      totalEquipmentCount: equipmentList.length,
      equippedCount: equipmentList.filter(eq => eq.isEquipped).length
    };
  });

  const catalogSet = {};
  Object.keys(HERO_EQUIPMENT_CATALOG).forEach(heroName => {
    HERO_EQUIPMENT_CATALOG[heroName].forEach(name => {
      catalogSet[name] = true;
    });
  });

  const otherEquipment = ownedEquipmentList
    .filter(eq => !catalogSet[eq.name])
    .map(eq => {
      const normalized = normalizeUnit(eq, 'equipment');
      normalized.isOwned = true;
      normalized.isMissing = false;
      normalized.ownerHeroName = HERO_EQUIPMENT_OWNER_MAP[eq.name] || '';
      return normalized;
    });

  return {
    heroCards,
    otherEquipment
  };
}

function buildHomeworldSections(player) {
  if (!player) return { sections: [], summary: {} };

  const sections = [];

  // 英雄 + 装备合并
  const heroEquipmentData = buildHeroEquipmentGroups(player);
  const heroCards = heroEquipmentData.heroCards;

  if (heroCards.length > 0) {
    const heroLevelTotal = heroCards.reduce((sum, h) => sum + h.level, 0);
    const heroMaxTotal = heroCards.reduce((sum, h) => sum + h.maxLevel, 0);

    sections.push({
      key: 'heroes',
      title: '英雄 / 装备',
      desc: '英雄等级与全部英雄装备',
      heroCards,
      otherEquipment: heroEquipmentData.otherEquipment,
      progressText: `${heroLevelTotal}/${heroMaxTotal}`,
      category: 'heroes',
      layout: 'heroEquipment'
    });
  }

  // 兵种（排除超级兵种和宠物）
  const petNames = ['L.A.S.S.I', 'Mighty Yak', 'Electro Owl', 'Unicorn', 'Frosty', 'Diggy', 'Poison Lizard', 'Phoenix', 'Spirit Fox', 'Angry Jelly', 'Sneezy', 'Greedy Raven'];

  const troops = (player.troops || [])
    .filter(t => {
      if (t.village === 'builderBase') return false;
      const isSuper = t.name && (t.name.includes('Super ') || t.superTroopUnlocked);
      const isPet = petNames.some(p => t.name === p);
      return !isSuper && !isPet;
    })
    .map(t => normalizeUnit(t, 'troop'));

  if (troops.length > 0) {
    const maxCount = troops.filter(t => t.isMax).length;
    sections.push({
      key: 'troops',
      title: '兵种',
      desc: '主村兵种等级',
      items: troops,
      progressText: `${maxCount}/${troops.length} 满级`,
      category: 'troops'
    });
  }

  // 法术
  const spells = (player.spells || [])
    .filter(s => s.village === 'home' || !s.village)
    .map(s => normalizeUnit(s, 'spell'));

  if (spells.length > 0) {
    const maxCount = spells.filter(s => s.isMax).length;
    sections.push({
      key: 'spells',
      title: '法术',
      desc: '主村法术等级',
      items: spells,
      progressText: `${maxCount}/${spells.length} 满级`,
      category: 'spells'
    });
  }

  // 攻城器械
  const sieges = (player.troops || [])
    .filter(t => t.village === 'home' && t.name && ['Wall Wrecker', 'Battle Blimp', 'Stone Slammer', 'Siege Barracks', 'Log Launcher', 'Flame Flinger', 'Battle Drill'].includes(t.name))
    .map(t => normalizeUnit(t, 'siege'));

  if (sieges.length > 0) {
    const maxCount = sieges.filter(s => s.isMax).length;
    sections.push({
      key: 'sieges',
      title: '攻城器械',
      desc: '攻城器械等级',
      items: sieges,
      progressText: `${maxCount}/${sieges.length} 满级`,
      category: 'sieges'
    });
  }

  // 宠物
  const pets = (player.troops || [])
    .filter(t => t.village === 'home' && petNames.includes(t.name))
    .map(t => normalizeUnit(t, 'pet'));

  if (pets.length > 0) {
    const maxCount = pets.filter(p => p.isMax).length;
    sections.push({
      key: 'pets',
      title: '宠物',
      desc: '英雄宠物等级',
      items: pets,
      progressText: `${maxCount}/${pets.length} 满级`,
      category: 'pets'
    });
  }

  // 汇总
  const heroTotalLevel = heroCards.reduce((sum, h) => sum + h.level, 0);
  const heroMaxLevel = heroCards.reduce((sum, h) => sum + h.maxLevel, 0);

  const allHeroEquipment = (player.heroEquipment || []).filter(eq => eq.village === 'home' || !eq.village);
  const equipmentUnits = allHeroEquipment.map(eq => normalizeUnit(eq, 'equipment'));
  const equipmentMaxCount = equipmentUnits.filter(e => e.isMax).length;

  const troopMaxCount = troops.filter(t => t.isMax).length;
  const spellMaxCount = spells.filter(s => s.isMax).length;

  const summary = {
    heroLevelText: `${heroTotalLevel}/${heroMaxLevel}`,
    equipmentText: `${equipmentMaxCount}/${equipmentUnits.length}`,
    troopMaxText: `${troopMaxCount}/${troops.length}`,
    spellMaxText: `${spellMaxCount}/${spells.length}`
  };

  return { sections, summary };
}

Page({
  data: {
    loading: true,
    error: '',
    playerProcessed: null,
    sections: [],
    visibleSections: [],
    summary: {},
    categories: [
      { key: 'all', name: '全部' },
      { key: 'heroes', name: '英雄' },
      { key: 'troops', name: '兵种' },
      { key: 'spells', name: '法术' },
      { key: 'sieges', name: '攻城' },
      { key: 'pets', name: '宠物' }
    ],
    activeCategory: 'heroes'
  },

  onLoad() {
    this.loadData();
  },

  async loadData() {
    this.setData({ loading: true, error: '' });

    try {
      await iconService.initIconManifest();
    } catch (err) {
      console.warn('[homeworld] init icon manifest failed:', err);
    }

    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.players || result.players.length === 0) {
          this.setData({ error: '请先绑定玩家账号', loading: false });
          return;
        }
        const defaultTag = result.defaultPlayerTag || result.players[0].playerTag;
        if (!defaultTag) {
          this.setData({ error: '请先绑定玩家账号', loading: false });
          return;
        }
        this.loadPlayerFull(defaultTag);
      },
      fail: () => {
        this.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  loadPlayerFull(playerTag) {
    const cacheKey = cache.makePlayerFullKey(playerTag);
    const cached = cache.getCache(cacheKey);
    if (cached.hit && !cached.expired) {
      this.applyPlayer(cached.data);
      return;
    }

    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'getPlayerFull', playerTag },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.data) {
          cache.setCache(cacheKey, result.data);
          this.applyPlayer(result.data);
        } else {
          const expired = cache.getCache(cacheKey);
          if (expired.hit) {
            this.applyPlayer(expired.data);
          } else {
            this.setData({ error: result.message || '读取失败', loading: false });
          }
        }
      },
      fail: () => {
        const expired = cache.getCache(cacheKey);
        if (expired.hit) {
          this.applyPlayer(expired.data);
        } else {
          this.setData({ error: '网络请求失败', loading: false });
        }
      }
    });
  },

  applyPlayer(player) {
    if (!player) {
      this.setData({ error: '玩家数据为空', loading: false });
      return;
    }

    const { sections, summary } = buildHomeworldSections(player);
    const { activeCategory } = this.data;
    const visibleSections = activeCategory === 'all'
      ? sections
      : sections.filter(s => s.category === activeCategory);

    this.setData({
      playerProcessed: player,
      sections,
      visibleSections,
      summary,
      loading: false,
      error: ''
    });

    this.preloadVisibleIcons(visibleSections);
  },

  setCategory(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeCategory: key });
    this.updateVisibleSections();
    this.preloadVisibleIcons(this.data.visibleSections);
  },

  updateVisibleSections() {
    const { activeCategory, sections } = this.data;
    if (activeCategory === 'all') {
      this.setData({ visibleSections: sections });
    } else {
      this.setData({
        visibleSections: sections.filter(s => s.category === activeCategory)
      });
    }
  },

  collectIconUrls(sections) {
    const urls = [];
    sections.forEach(section => {
      if (section.items) {
        section.items.forEach(item => {
          if (item.iconUrl) urls.push(item.iconUrl);
        });
      }
      if (section.heroCards) {
        section.heroCards.forEach(hero => {
          if (hero.iconUrl) urls.push(hero.iconUrl);
          (hero.equipmentList || []).forEach(eq => {
            if (eq.iconUrl) urls.push(eq.iconUrl);
          });
        });
      }
      if (section.otherEquipment) {
        section.otherEquipment.forEach(eq => {
          if (eq.iconUrl) urls.push(eq.iconUrl);
        });
      }
    });
    return Array.from(new Set(urls));
  },

  replaceIconUrls(sections, cachedMap) {
    return JSON.parse(JSON.stringify(sections)).map(section => {
      if (section.items) {
        section.items = section.items.map(item => ({
          ...item,
          iconUrl: cachedMap[item.iconUrl] || item.iconUrl
        }));
      }
      if (section.heroCards) {
        section.heroCards = section.heroCards.map(hero => ({
          ...hero,
          iconUrl: cachedMap[hero.iconUrl] || hero.iconUrl,
          equipmentList: (hero.equipmentList || []).map(eq => ({
            ...eq,
            iconUrl: cachedMap[eq.iconUrl] || eq.iconUrl
          }))
        }));
      }
      if (section.otherEquipment) {
        section.otherEquipment = section.otherEquipment.map(eq => ({
          ...eq,
          iconUrl: cachedMap[eq.iconUrl] || eq.iconUrl
        }));
      }
      return section;
    });
  },

  async preloadVisibleIcons(visibleSections) {
    const urls = this.collectIconUrls(visibleSections);
    if (urls.length === 0) return;

    await iconCacheService.preloadIcons(urls);

    const cachedMap = {};
    for (const url of urls) {
      cachedMap[url] = await iconCacheService.getCachedIconUrl(url);
    }

    const patched = this.replaceIconUrls(this.data.sections, cachedMap);
    const patchedVisible = this.replaceIconUrls(visibleSections, cachedMap);
    this.setData({ sections: patched, visibleSections: patchedVisible });
  },

  openUnitDetail(e) {
    const unit = e.currentTarget.dataset.unit;
    if (!unit) return;

    let content = '';

    if (unit.type === 'equipment' && unit.isMissing) {
      content = `所属英雄：${translateItemName(unit.ownerHeroName)}\n状态：未拥有\n等级：-`;
    } else {
      content = `当前等级：${unit.level}\n最高等级：${unit.maxLevel || '-'}\n状态：${unit.isMax ? '满级 ✓' : '差 ' + unit.diff + ' 级'}`;

      if (unit.type === 'equipment') {
        if (unit.ownerHeroName) {
          content += `\n所属英雄：${translateItemName(unit.ownerHeroName)}`;
        }
        content += `\n装备状态：${unit.isEquipped ? '已装备' : '未装备'}`;
      }
    }

    wx.showModal({
      title: unit.nameCn || unit.name,
      content,
      showCancel: false
    });
  },

  onRetry() {
    this.loadData();
  },

  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 主世界信息',
      path: '/pages/homeworld/index/index'
    };
  }
});
