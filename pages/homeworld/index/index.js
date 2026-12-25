const { callApi } = require('../../../utils/api');
const cache = require('../../../utils/cache');
const bindingDomain = require('../../../utils/cache/domains/binding');
const cnStore = require('../../../utils/cnAccountStore');
const { translateItemName, formatNumber, formatRole, translateLeagueTierName, translateLeagueTierId } = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');
const iconCacheService = require('../../../utils/iconCacheService');
const leagueStats = require('../../../utils/cocLeagueStats');

// ========== 接口封装 ==========

function callCloud(name, data) {
  return callApi(name, data);
}

// ========== 完整目录 ==========

const HOME_HERO_NAMES = [
  'Barbarian King', 'Archer Queen', 'Grand Warden',
  'Royal Champion', 'Minion Prince', 'Dragon Duke'
];

const HERO_EQUIPMENT_CATALOG = {
  'Barbarian King': [
    'Barbarian Puppet', 'Rage Vial', 'Earthquake Boots', 'Vampstache',
    'Giant Gauntlet', 'Spiky Ball', 'Snake Bracelet', 'Stick Horse', 'Blizzard Axe'
  ],
  'Archer Queen': [
    'Archer Puppet', 'Invisibility Vial', 'Giant Arrow', 'Healer Puppet',
    'Frozen Arrow', 'Magic Mirror', 'Action Figure', 'Monolith Arrow'
  ],
  'Grand Warden': [
    'Eternal Tome', 'Life Gem', 'Healing Tome', 'Rage Gem',
    'Fireball', 'Heroic Torch', 'Lavaloon Puppet'
  ],
  'Royal Champion': [
    'Seeking Shield', 'Royal Gem', 'Hog Rider Puppet', 'Haste Vial',
    'Rocket Spear', 'Electro Boots', 'Frost Flake'
  ],
  'Minion Prince': [
    'Henchmen Puppet', 'Dark Orb', 'Metal Pants', 'Noble Iron',
    'Meteor Staff', 'Dark Crown', 'Portal Pendant'
  ],
  'Dragon Duke': [
    'Fire Heart', 'Stun Blaster', 'Flame Blower', 'Rocket Backpack',
    'Electro Fangs', 'Revenge Deck'
  ]
};

const HOME_TROOP_NAMES = [
  'Barbarian', 'Archer', 'Goblin', 'Giant', 'Wall Breaker',
  'Balloon', 'Wizard', 'Healer', 'Dragon', 'P.E.K.K.A',
  'Minion', 'Hog Rider', 'Valkyrie', 'Golem', 'Witch',
  'Lava Hound', 'Bowler', 'Baby Dragon', 'Miner', 'Yeti',
  'Ice Golem', 'Electro Dragon', 'Dragon Rider', 'Headhunter',
  'Electro Titan', 'Apprentice Warden', 'Root Rider', 'Druid',
  'Thrower', 'Furnace', 'Meteor Golem', 'Ruin Witch'
];

const HOME_SUPER_TROOP_NAMES = [
  'Super Barbarian', 'Super Archer', 'Super Wall Breaker', 'Super Giant',
  'Sneaky Goblin', 'Rocket Balloon', 'Super Wizard', 'Super Dragon',
  'Inferno Dragon', 'Super Minion', 'Super Valkyrie', 'Super Witch',
  'Ice Hound', 'Super Bowler', 'Super Miner', 'Super Hog Rider', 'Super Yeti'
];

const HOME_SPELL_NAMES = [
  'Lightning Spell', 'Healing Spell', 'Rage Spell', 'Jump Spell',
  'Freeze Spell', 'Poison Spell', 'Earthquake Spell', 'Haste Spell',
  'Clone Spell', 'Skeleton Spell', 'Bat Spell', 'Invisibility Spell',
  'Recall Spell', 'Overgrowth Spell', 'Revive Spell', 'Ice Block Spell',
  'Totem Spell', 'Angry Spell', 'Heroic Spell'
];

const HOME_SIEGE_NAMES = [
  'Wall Wrecker', 'Battle Blimp', 'Stone Slammer', 'Siege Barracks',
  'Log Launcher', 'Flame Flinger', 'Battle Drill', 'Troop Launcher', 'Sky Wagon'
];

const HOME_PET_NAMES = [
  'L.A.S.S.I', 'Mighty Yak', 'Electro Owl', 'Unicorn',
  'Frosty', 'Diggy', 'Poison Lizard', 'Phoenix',
  'Spirit Fox', 'Angry Jelly', 'Sneezy', 'Greedy Raven'
];

const HOME_SQUAD_NAMES = [
  'Barch Squad', 'Giant Wizard Squad', 'Wall Breaker Squad', 'Minion Squad',
  'Balloon Squad', 'Golem Witch Squad', 'Hog Rider Squad', 'Miner Squad',
  'Healer Squad', 'P.E.K.K.A Titan Squad', 'Dragons Squad', 'Baby Dragon Squad'
];

const HERO_ORDER = [
  'Barbarian King', 'Archer Queen', 'Grand Warden',
  'Royal Champion', 'Minion Prince', 'Dragon Duke'
];

// ========== 工具函数 ==========

function normalizeUnit(unit, type) {
  const name = unit.name || '';
  const nameCn = translateItemName(name);
  const level = Number(unit.level || 0);
  const maxLevel = Number(unit.maxLevel || 0);
  const isMax = level >= maxLevel && maxLevel > 0;
  const diff = Math.max(0, maxLevel - level);

  let shortName = nameCn.substring(0, 2);
  if (type === 'hero') shortName = nameCn.substring(0, 1);

  const iconUrl = iconService.getIconByType(type, name);

  return {
    name, nameCn, shortName, level, maxLevel, isMax, diff,
    iconUrl, iconError: false, type
  };
}

function buildOwnedMap(list) {
  const map = {};
  (list || []).forEach(item => {
    if (item && item.name) map[item.name] = item;
  });
  return map;
}

function buildCatalogUnits(catalogNames, ownedList, type) {
  const ownedMap = buildOwnedMap(ownedList);
  const fullNames = catalogNames.slice();
  // 动态追加 API 新增但尚未进入静态目录的单位，避免静默漏显
  (ownedList || []).forEach(item => {
    if (item && item.name && fullNames.indexOf(item.name) === -1) {
      fullNames.push(item.name);
    }
  });
  return fullNames.map(name => {
    const owned = ownedMap[name];
    const base = owned || { name, level: 0, maxLevel: 0, village: 'home' };
    const unit = normalizeUnit(base, type);
    unit.isOwned = !!owned;
    unit.isMissing = !owned;
    unit.isSuperActive = !!(owned && owned.superTroopIsActive);
    if (!owned) {
      unit.level = 0; unit.maxLevel = 0; unit.isMax = false; unit.diff = 0;
      unit.levelText = '-'; unit.statusText = '未解锁';
    } else {
      unit.levelText = String(unit.level);
      unit.statusText = unit.isMax ? '满级' : `差${unit.diff}`;
    }
    return unit;
  });
}

// ========== 英雄装备 ==========

function getEquippedEquipmentSet(player) {
  const set = {};
  (player.heroes || []).forEach(hero => {
    (hero.equipment || []).forEach(eq => {
      if (!eq || !eq.name) return;
      set[hero.name + '::' + eq.name] = true;
    });
  });
  return set;
}

function buildHeroEquipmentGroups(player) {
  const ownedEquipmentList = (player.heroEquipment || [])
    .filter(eq => eq.village === 'home' || !eq.village);
  const ownedEquipmentMap = buildOwnedMap(ownedEquipmentList);
  const equippedSet = getEquippedEquipmentSet(player);

  const ownedHeroesList = (player.heroes || []).filter(h => h.village === 'home' || !h.village);
  const ownedHeroesMap = buildOwnedMap(ownedHeroesList);

  const sortedHeroNames = HOME_HERO_NAMES.slice().sort((a, b) => {
    return HERO_ORDER.indexOf(a) - HERO_ORDER.indexOf(b);
  });
  ownedHeroesList.forEach(h => {
    if (h && h.name && sortedHeroNames.indexOf(h.name) === -1) {
      sortedHeroNames.push(h.name);
    }
  });

  // 记录已归属到目录的装备，动态归属新装备
  const catalogEquipmentSet = new Set();
  Object.keys(HERO_EQUIPMENT_CATALOG).forEach(hName => {
    (HERO_EQUIPMENT_CATALOG[hName] || []).forEach(eqName => catalogEquipmentSet.add(eqName));
  });
  const dynamicHeroEquipMap = {};
  ownedHeroesList.forEach(h => {
    (h.equipment || []).forEach(eq => {
      if (eq && eq.name && !catalogEquipmentSet.has(eq.name)) {
        if (!dynamicHeroEquipMap[h.name]) dynamicHeroEquipMap[h.name] = [];
        if (dynamicHeroEquipMap[h.name].indexOf(eq.name) === -1) dynamicHeroEquipMap[h.name].push(eq.name);
        catalogEquipmentSet.add(eq.name);
      }
    });
  });

  const heroCards = sortedHeroNames.map(heroName => {
    const ownedHero = ownedHeroesMap[heroName];
    const heroUnit = normalizeUnit(ownedHero || { name: heroName }, 'hero');
    heroUnit.isOwned = !!ownedHero;
    heroUnit.isMissing = !ownedHero;
    if (!ownedHero) {
      heroUnit.level = 0; heroUnit.maxLevel = 0; heroUnit.isMax = false; heroUnit.diff = 0;
      heroUnit.levelText = '-'; heroUnit.statusText = '未解锁';
    } else {
      heroUnit.levelText = String(heroUnit.level);
      heroUnit.statusText = heroUnit.isMax ? '满级' : `差${heroUnit.diff}`;
    }

    const catalogNames = (HERO_EQUIPMENT_CATALOG[heroName] || []).concat(dynamicHeroEquipMap[heroName] || []);
    const equipmentList = catalogNames.map(eqName => {
      const owned = ownedEquipmentMap[eqName];
      const base = owned || { name: eqName, level: 0, maxLevel: 0, village: 'home' };
      const normalized = normalizeUnit(base, 'equipment');
      normalized.ownerHeroName = heroName;
      normalized.isOwned = !!owned;
      normalized.isMissing = !owned;
      normalized.isEquipped = !!equippedSet[heroName + '::' + eqName];
      if (!owned) {
        normalized.level = 0; normalized.maxLevel = 0; normalized.isMax = false; normalized.diff = 0;
        normalized.levelText = '-'; normalized.statusText = '未拥有';
      } else {
        normalized.levelText = String(normalized.level);
        normalized.statusText = normalized.isMax ? '满级' : `差${normalized.diff}`;
      }
      return normalized;
    });

    const ownedCount = equipmentList.filter(eq => eq.isOwned).length;
    const maxCount = equipmentList.filter(eq => eq.isOwned && eq.isMax).length;

    return {
      ...heroUnit, equipmentList,
      equipmentProgressText: `${maxCount}/${ownedCount} 满级`,
      ownedEquipmentCount: ownedCount,
      totalEquipmentCount: catalogNames.length,
      equippedCount: equipmentList.filter(eq => eq.isEquipped).length
    };
  });

  // 兜底：若 API 返回了尚未归属英雄的新装备，单独显示以免漏显
  const uncategorizedEquipment = ownedEquipmentList.filter(eq => eq && eq.name && !catalogEquipmentSet.has(eq.name));
  if (uncategorizedEquipment.length > 0) {
    const extraList = uncategorizedEquipment.map(owned => {
      const normalized = normalizeUnit(owned, 'equipment');
      normalized.ownerHeroName = '';
      normalized.isOwned = true;
      normalized.isMissing = false;
      normalized.isEquipped = false;
      normalized.levelText = String(normalized.level);
      normalized.statusText = normalized.isMax ? '满级' : `差${normalized.diff}`;
      return normalized;
    });
    const maxCount = extraList.filter(eq => eq.isMax).length;
    heroCards.push({
      name: 'Other Equipment',
      nameCn: '新增装备',
      shortName: '新',
      level: extraList.length,
      maxLevel: extraList.length,
      isMax: maxCount === extraList.length,
      diff: 0,
      iconUrl: '',
      iconError: false,
      type: 'hero',
      isOwned: true,
      isMissing: false,
      levelText: String(extraList.length),
      statusText: `${maxCount}/${extraList.length} 满级`,
      equipmentList: extraList,
      equipmentProgressText: `${maxCount}/${extraList.length} 满级`,
      ownedEquipmentCount: extraList.length,
      totalEquipmentCount: extraList.length,
      equippedCount: 0
    });
  }

  return heroCards;
}

// ========== Section 构建 ==========

function buildHomeworldSections(player) {
  if (!player) return { sections: [], summary: {} };
  const sections = [];

  const heroCards = buildHeroEquipmentGroups(player);
  if (heroCards.length > 0) {
    const heroLevelTotal = heroCards.reduce((sum, h) => sum + h.level, 0);
    const heroMaxTotal = heroCards.reduce((sum, h) => sum + (h.maxLevel || 0), 0);
    const heroOwnedCount = heroCards.filter(h => h.isOwned).length;
    const heroMaxCount = heroCards.filter(h => h.isOwned && h.isMax).length;
    sections.push({
      key: 'heroes', title: '英雄 / 装备',
      desc: `${heroOwnedCount}/${heroCards.length} 已解锁`,
      heroCards, progressText: `${heroMaxCount}/${heroOwnedCount} 满级`,
      category: 'heroes', layout: 'heroEquipment'
    });
  }

  const allHomeTroops = (player.troops || []).filter(t => t.village === 'home' || !t.village);
  const specialTroopSet = new Set([
    ...HOME_SUPER_TROOP_NAMES,
    ...HOME_SIEGE_NAMES,
    ...HOME_PET_NAMES,
    ...HOME_SQUAD_NAMES
  ]);

  // 常规兵种（排除超级兵、攻城、宠物、小队；保留未知新增常规兵种以免漏显）
  const ownedTroops = allHomeTroops.filter(t =>
    HOME_TROOP_NAMES.includes(t.name) || !specialTroopSet.has(t.name)
  );
  const troops = buildCatalogUnits(HOME_TROOP_NAMES, ownedTroops, 'troop');
  sections.push({
    key: 'troops', title: '兵种',
    desc: `${troops.filter(t => t.isOwned).length}/${troops.length} 已解锁`,
    items: troops, progressText: `${troops.filter(t => t.isOwned && t.isMax).length}/${troops.filter(t => t.isOwned).length} 满级`,
    category: 'troops'
  });

  // 法术（含未知新增法术）
  const ownedSpells = (player.spells || []).filter(s => s.village === 'home' || !s.village);
  const spells = buildCatalogUnits(HOME_SPELL_NAMES, ownedSpells, 'spell');
  sections.push({
    key: 'spells', title: '法术',
    desc: `${spells.filter(s => s.isOwned).length}/${spells.length} 已解锁`,
    items: spells, progressText: `${spells.filter(s => s.isOwned && s.isMax).length}/${spells.filter(s => s.isOwned).length} 满级`,
    category: 'spells'
  });

  const ownedSieges = allHomeTroops.filter(t => HOME_SIEGE_NAMES.includes(t.name));
  const sieges = buildCatalogUnits(HOME_SIEGE_NAMES, ownedSieges, 'siege');
  sections.push({
    key: 'sieges', title: '攻城器械',
    desc: `${sieges.filter(s => s.isOwned).length}/${sieges.length} 已解锁`,
    items: sieges, progressText: `${sieges.filter(s => s.isOwned && s.isMax).length}/${sieges.filter(s => s.isOwned).length} 满级`,
    category: 'sieges'
  });

  const ownedPets = allHomeTroops.filter(t => HOME_PET_NAMES.includes(t.name));
  const pets = buildCatalogUnits(HOME_PET_NAMES, ownedPets, 'pet');
  sections.push({
    key: 'pets', title: '宠物',
    desc: `${pets.filter(p => p.isOwned).length}/${pets.length} 已解锁`,
    items: pets, progressText: `${pets.filter(p => p.isOwned && p.isMax).length}/${pets.filter(p => p.isOwned).length} 满级`,
    category: 'pets'
  });

  // 19本小队（有解锁或19本时展示，保持低本页面简洁）
  const ownedSquads = allHomeTroops.filter(t => HOME_SQUAD_NAMES.includes(t.name));
  if (ownedSquads.length > 0 || (player.townHallLevel || 0) >= 19) {
    const squads = buildCatalogUnits(HOME_SQUAD_NAMES, ownedSquads, 'squad');
    sections.push({
      key: 'squads', title: '小队',
      desc: `${squads.filter(s => s.isOwned).length}/${squads.length} 已解锁`,
      items: squads, progressText: `${squads.filter(s => s.isOwned && s.isMax).length}/${squads.filter(s => s.isOwned).length} 满级`,
      category: 'squads'
    });
  }

  const heroTotalLevel = heroCards.reduce((sum, h) => sum + h.level, 0);
  const heroMaxLevel = heroCards.reduce((sum, h) => sum + (h.maxLevel || 0), 0);
  const heroOwnedCount = heroCards.filter(h => h.isOwned).length;
  let totalEquipmentCount = 0, ownedEquipmentCount = 0;
  heroCards.forEach(hero => {
    totalEquipmentCount += hero.totalEquipmentCount;
    ownedEquipmentCount += hero.ownedEquipmentCount;
  });

  const troopOwned = troops.filter(t => t.isOwned).length;
  const troopMax = troops.filter(t => t.isOwned && t.isMax).length;
  const spellOwned = spells.filter(s => s.isOwned).length;
  const spellMax = spells.filter(s => s.isOwned && s.isMax).length;

  return {
    sections,
    summary: {
      heroLevelText: `${heroTotalLevel}/${heroMaxLevel}`,
      equipmentText: `${ownedEquipmentCount}/${totalEquipmentCount}`,
      troopMaxText: `${troopMax}/${troopOwned}`,
      spellMaxText: `${spellMax}/${spellOwned}`
    }
  };
}

// ========== 页面 ==========

Page({
  data: {
    loading: true,
    error: '',
    playerProcessed: null,
    targetPlayerTag: '',
    topProfile: null,
    sections: [],
    visibleSections: [],
    summary: {},
    collapsedSections: {},
    categories: [
      { key: 'all', name: '全部' },
      { key: 'heroes', name: '英雄' },
      { key: 'troops', name: '兵种' },
      { key: 'spells', name: '法术' },
      { key: 'sieges', name: '攻城' },
      { key: 'pets', name: '宠物' },
      { key: 'squads', name: '小队' }
    ],
    activeCategory: 'all'
  },

  iconPreloadToken: 0,
  iconManifestPromise: null,
  preloadTimers: [],
  leagueHistoryCache: {},

  onLoad(options) {
    if (iconService.onManifestUpdated) {
      this.offIconManifestUpdated = iconService.onManifestUpdated(() => {
        this.refreshIconsOnly();
      });
    }

    const targetPlayerTag = decodeURIComponent((options && (options.playerTag || options.tag)) || '');
    this.setData({ targetPlayerTag });
    this.loadData({ playerTag: targetPlayerTag });
  },

  onUnload() {
    if (this.offIconManifestUpdated) {
      this.offIconManifestUpdated();
      this.offIconManifestUpdated = null;
    }
    if (this.preloadTimers) {
      this.preloadTimers.forEach(t => clearTimeout(t));
      this.preloadTimers = null;
    }
    // 清空页面级缓存
    this.leagueHistoryCache = {};
    // 终止未完成的图标预加载
    this.iconPreloadToken++;
    // 清理过期图标缓存
    iconCacheService.forceCleanup();
  },

  // ========== 图标 manifest 后台初始化 ==========

  ensureIconManifestInBackground() {
    if (this.iconManifestPromise) return this.iconManifestPromise;

    this.iconManifestPromise = iconService.initIconManifest({
      backgroundRefresh: true
    }).catch(err => {
      console.warn('[homeworld] init icon manifest failed:', err);
    }).finally(() => {
      this.iconManifestPromise = null;
    });

    return this.iconManifestPromise;
  },

  // ========== 数据加载 ==========

  async loadData(options = {}) {
    const keepOld = options.keepOld === true;
    const explicitPlayerTag = decodeURIComponent(options.playerTag || this.data.targetPlayerTag || '');

    if (!keepOld && !this.data.playerProcessed) {
      this.setData({ loading: true, error: '' });
    } else {
      this.setData({ error: '' });
    }

    this.ensureIconManifestInBackground();

    if (explicitPlayerTag) {
      this.setData({ hasPlayer: true });
      await this.loadPlayerFull(explicitPlayerTag, options);
      return;
    }

    const { DEFAULT_PLAYER } = require('../../../utils/storageKeys');
    const localDefaultPlayer = wx.getStorageSync(DEFAULT_PLAYER);
    if (!options.forceRefresh && localDefaultPlayer && localDefaultPlayer.playerTag) {
      await this.loadPlayerFull(localDefaultPlayer.playerTag, options);
      if (this.data.playerProcessed) return;
    }

    try {
      const res = await bindingDomain.getPlayers({ preferCache: !options.forceRefresh, forceRefresh: !!options.forceRefresh });
      const players = (res && Array.isArray(res.data)) ? res.data : [];
      if (players.length === 0) {
        this.setData({ error: '请先绑定或导入玩家账号', loading: false });
        return;
      }
      const defaultPlayerInfo = players.find(p => p.isDefault) || players[0];
      const defaultTag = defaultPlayerInfo && defaultPlayerInfo.playerTag;
      if (!defaultTag) {
        this.setData({ error: '请先绑定或导入玩家账号', loading: false });
        return;
      }

      wx.setStorageSync(DEFAULT_PLAYER, defaultPlayerInfo);
      await this.loadPlayerFull(defaultTag, options);
    } catch (err) {
      console.warn('[homeworld] loadData failed:', err);
      if (!this.data.playerProcessed) {
        this.setData({ error: '网络请求失败', loading: false });
      }
    }
  },

  async loadPlayerFull(playerTag, options = {}) {
    // 国服 JSON 账号：0ms 本地适配直出
    const cnPlayer = cnStore.getAdaptedPlayer(playerTag);
    if (cnPlayer) {
      await this.applyPlayer(cnPlayer);
      return;
    }

    const cacheKey = cache.makePlayerFullKey(playerTag);
    const cached = cache.getCache(cacheKey);

    if (!options.forceRefresh && cached.hit && !cached.expired) {
      await this.applyPlayer(cached.data);
      return;
    }

    try {
      const res = await callCloud('accountService', {
        action: 'getPlayerFull', playerTag, forceRefresh: !!options.forceRefresh
      });
      const result = res.result || {};
      if (result.ok && result.data) {
        cache.setCache(cacheKey, result.data);
        await this.applyPlayer(result.data);
        return;
      }
      const expired = cache.getCache(cacheKey);
      if (expired.hit) {
        await this.applyPlayer(expired.data);
        return;
      }
      this.setData({ error: result.message || '读取失败', loading: false });
    } catch (err) {
      console.warn('[homeworld] loadPlayerFull failed:', err);
      const expired = cache.getCache(cacheKey);
      if (expired.hit) {
        await this.applyPlayer(expired.data);
        return;
      }
      this.setData({ error: '网络请求失败', loading: false });
    }
  },

  // ========== 核心：applyPlayer ==========

  async applyPlayer(player) {
    if (!player) {
      this.setData({ error: '玩家数据为空', loading: false });
      return;
    }

    this._rawPlayer = player;
    const { sections, summary } = buildHomeworldSections(player);
    this._allSections = sections;
    const hasSquads = sections.some(s => s.category === 'squads');
    const categories = [
      { key: 'all', name: '全部' },
      { key: 'heroes', name: '英雄' },
      { key: 'troops', name: '兵种' },
      { key: 'spells', name: '法术' },
      { key: 'sieges', name: '攻城' },
      { key: 'pets', name: '宠物' }
    ];
    if (hasSquads) categories.push({ key: 'squads', name: '小队' });

    const activeCategory = this.data.activeCategory || 'all';
    const visibleSections = this.getVisibleSections(sections, activeCategory);
    const initialTopProfile = this.buildTopProfile(player, { items: [] });

    // 先渲染主体与全部单位，再异步补齐联赛历史，避免首屏被 leagueHistory 阻塞
    this.setData({
      playerProcessed: { tag: player.tag || '' },
      categories,
      visibleSections,
      summary,
      topProfile: initialTopProfile,
      loading: false,
      error: ''
    });

    this.preloadVisibleIcons(visibleSections);
    this.schedulePreloadOtherCategoryIcons();

    if (player.isCn || player.region === 'cn') {
      return;
    }

    try {
      const leagueHistory = await this.fetchLeagueHistory(player.tag || '');
      if (this._rawPlayer === player && leagueHistory && leagueHistory.items && leagueHistory.items.length > 0) {
        const enrichedTop = this.buildTopProfile(player, leagueHistory);
        this.setData({ topProfile: enrichedTop });
      }
    } catch (err) {
      console.warn('[homeworld] league history ignored:', err);
    }
  },

  // ========== leagueHistory 缓存 ==========

  async fetchLeagueHistory(playerTag) {
    if (!playerTag) return { items: [] };

    if (this.leagueHistoryCache && this.leagueHistoryCache[playerTag]) {
      return this.leagueHistoryCache[playerTag];
    }

    try {
      const res = await callCloud('cocApiService', {
        action: 'getPlayerLeagueHistory', playerTag
      });
      const result = res.result || {};
      if (result.ok && result.data) {
        this.leagueHistoryCache = this.leagueHistoryCache || {};
        this.leagueHistoryCache[playerTag] = result.data;
        return result.data;
      }
    } catch (err) {
      console.warn('[homeworld] fetch league history failed:', err);
    }

    return { items: [] };
  },

  // ========== 仅刷新图标（manifest 更新后） ==========

  refreshIconsOnly() {
    const player = this._rawPlayer;
    const old = this.data.topProfile;
    if (!player || !old) return;

    const { sections } = buildHomeworldSections(player);
    this._allSections = sections;
    const visibleSections = this.getVisibleSections(sections, this.data.activeCategory || 'all');
    const iconProfile = this.buildTopProfile(player, { items: [] });

    const nextRows = (old.rightLeagueRows || []).map(row => {
      const iconRow = (iconProfile.rightLeagueRows || []).find(r => r.key === row.key);
      return iconRow ? { ...row, iconUrl: iconRow.iconUrl } : row;
    });

    this.setData({
      visibleSections,
      topProfile: { ...old, townHallIconUrl: iconProfile.townHallIconUrl, rightLeagueRows: nextRows }
    });

    this.preloadVisibleIcons(visibleSections);
  },

  // ========== 顶部资料卡 ==========

  buildTopProfile(player, leagueHistory) {
    const townHallLevel = player.townHallLevel || 0;
    const townHallIconUrl = iconService.getTownHallIcon
      ? iconService.getTownHallIcon(townHallLevel) : '';

    const leagueTierIconUrl = iconService.getLeagueTierIcon(player);

    const oldLeagueIconUrl =
      player.league &&
      player.league.iconUrls &&
      (player.league.iconUrls.tiny || player.league.iconUrls.small || player.league.iconUrls.medium) || '';

    const roleText = formatRole(player.role);
    const validRoleText = roleText && roleText !== '未知' ? roleText : '';

    const isCn = !!(player.isCn || player.region === 'cn');
    if (isCn) {
      const cnMeta = player.cnMeta || {};
      const rows = [];
      if ((cnMeta.overallPct || 0) > 0) {
        rows.push({
          key: 'cnProgress',
          iconUrl: iconService.getIconByType('village', "Builder's Hut") || townHallIconUrl,
          title: '全村进度',
          primary: cnMeta.syncTimeText || '刚刚同步',
          value: cnMeta.overallPct + '%'
        });
      }
      rows.push({
        key: 'cnHero',
        iconUrl: iconService.getHeroIcon('Barbarian King'),
        title: '英雄总级',
        primary: '主世界已解锁英雄',
        value: String(cnMeta.heroTotalLevel || 0)
      });
      if ((cnMeta.equipmentOwned || 0) > 0) {
        rows.push({
          key: 'cnEquip',
          iconUrl: iconService.getEquipmentIcon('Spiky Ball'),
          title: '英雄装备',
          primary: 'JSON 已同步',
          value: cnMeta.equipmentOwned + ' 件'
        });
      }
      if ((cnMeta.activeUpgradeCount || 0) > 0) {
        rows.push({
          key: 'cnSync',
          iconUrl: iconService.getStaticIcon('clan-cwl'),
          title: '正在升级',
          primary: cnMeta.syncTimeText || '刚刚同步',
          value: cnMeta.activeUpgradeCount + ' 项'
        });
      }
      return {
        isCn: true,
        name: player.name || '国服首领',
        tag: player.tag || '',
        expLevel: '',
        levelBgIconUrl: '',
        roleText: '',
        townHallLevel,
        townHallIconUrl,
        rightLeagueRows: rows.slice(0, 3)
      };
    }

    const topSummary = leagueStats.buildTopLeagueSummary(player, leagueHistory || { items: [] });

    return {
      name: player.name || '未知玩家',
      tag: player.tag || '',
      expLevel: player.expLevel || 0,
      levelBgIconUrl: iconService.getStaticIcon('lv-bg'),
      roleText: validRoleText,
      townHallLevel,
      townHallIconUrl,
      rightLeagueRows: [
        {
          key: 'current',
          iconUrl: leagueTierIconUrl,
          title: '当前段位',
          primary: (topSummary.tierId || (player.leagueTier && player.leagueTier.id)) ? translateLeagueTierId(topSummary.tierId || player.leagueTier.id) : (translateLeagueTierName(topSummary.tierName || (player.leagueTier && player.leagueTier.name)) || '暂无'),
          value: formatNumber(player.trophies || 0)
        },
        {
          key: 'newBest',
          iconUrl: leagueTierIconUrl,
          title: '历史最佳',
          value: topSummary.bestNewSeasonText || '暂无',
          primary: topSummary.bestNewPlacement ? `第 ${formatNumber(topSummary.bestNewPlacement)} 名` : ''
        },
        {
          key: 'oldBest',
          iconUrl: oldLeagueIconUrl,
          title: '旧赛季最佳',
          primary: topSummary.oldBestRank ? `第 ${formatNumber(topSummary.oldBestRank)} 名` : '',
          value: topSummary.oldBestText || formatNumber(player.bestTrophies || 0)
        }
      ]
    };
  },

  // ========== 分类切换 ==========

  getVisibleSections(sections, category) {
    if (category === 'all') return sections;
    return sections.filter(s => s.category === category);
  },

  setCategory(e) {
    const key = e.currentTarget.dataset.key;
    const visibleSections = this.getVisibleSections(this._allSections || [], key);
    this.setData({ activeCategory: key, visibleSections });
    this.preloadVisibleIcons(visibleSections);
  },

  toggleSectionCollapse(e) {
    if (this.data.activeCategory !== 'all') return;
    const key = e.currentTarget.dataset.key;
    this.setData({
      [`collapsedSections.${key}`]: !this.data.collapsedSections[key]
    });
  },

  // ========== 图标预加载 ==========

  collectIconUrls(sections) {
    const urls = [];
    sections.forEach(section => {
      if (section.items) {
        section.items.forEach(item => { if (item.iconUrl) urls.push(item.iconUrl); });
      }
      if (section.heroCards) {
        section.heroCards.forEach(hero => {
          if (hero.iconUrl) urls.push(hero.iconUrl);
          (hero.equipmentList || []).forEach(eq => { if (eq.iconUrl) urls.push(eq.iconUrl); });
        });
      }
    });
    return Array.from(new Set(urls));
  },

  replaceIconUrls(sections, cachedMap) {
    return JSON.parse(JSON.stringify(sections)).map(section => {
      if (section.items) {
        section.items = section.items.map(item => ({
          ...item, iconUrl: cachedMap[item.iconUrl] || item.iconUrl
        }));
      }
      if (section.heroCards) {
        section.heroCards = section.heroCards.map(hero => ({
          ...hero,
          iconUrl: cachedMap[hero.iconUrl] || hero.iconUrl,
          equipmentList: (hero.equipmentList || []).map(eq => ({
            ...eq, iconUrl: cachedMap[eq.iconUrl] || eq.iconUrl
          }))
        }));
      }
      return section;
    });
  },

  async preloadVisibleIcons(visibleSections) {
    const token = ++this.iconPreloadToken;
    try {
      const urls = this.collectIconUrls(visibleSections);
      if (urls.length === 0) return;

      const manifestVersion = iconService.getManifestVersion ? iconService.getManifestVersion() : '';
      const opts = { version: manifestVersion };

      await iconCacheService.preloadIcons(urls, opts);
      if (token !== this.iconPreloadToken) return;

      const cachedMap = {};
      for (const url of urls) {
        cachedMap[url] = await iconCacheService.getCachedIconUrl(url, opts);
      }
      if (token !== this.iconPreloadToken) return;

      const patchedVisible = this.replaceIconUrls(visibleSections, cachedMap);
      this.setData({ visibleSections: patchedVisible });
    } catch (err) {
      console.warn('[homeworld] preload icons failed:', err);
    }
  },

  async preloadCategoryIcons(categoryKey) {
    try {
      const sections = (this._allSections || []).filter(s => s.category === categoryKey);
      const urls = this.collectIconUrls(sections);
      if (urls.length === 0) return;
      const manifestVersion = iconService.getManifestVersion ? iconService.getManifestVersion() : '';
      await iconCacheService.preloadIcons(urls, { version: manifestVersion });
    } catch (e) {}
  },

  schedulePreloadOtherCategoryIcons() {
    if (this.preloadTimers) {
      this.preloadTimers.forEach(t => clearTimeout(t));
    }
    this.preloadTimers = [];

    const otherCategories = ['troops', 'spells', 'sieges', 'pets', 'squads'];
    otherCategories.forEach((cat, i) => {
      const timer = setTimeout(() => this.preloadCategoryIcons(cat), 1200 + i * 1200);
      this.preloadTimers.push(timer);
    });
  },

  // ========== 事件 ==========

  onIconError(e) {
    const { unitName, heroName, equipmentName } = e.currentTarget.dataset;
    const visible = this.data.visibleSections || [];
    const patch = {};
    visible.forEach((sec, sIdx) => {
      if (sec.heroCards) {
        sec.heroCards.forEach((hero, hIdx) => {
          if (heroName && hero.name === heroName) {
            patch[`visibleSections[${sIdx}].heroCards[${hIdx}].iconError`] = true;
          }
          if (equipmentName && hero.equipmentList) {
            hero.equipmentList.forEach((eq, eIdx) => {
              if (eq.name === equipmentName) {
                patch[`visibleSections[${sIdx}].heroCards[${hIdx}].equipmentList[${eIdx}].iconError`] = true;
              }
            });
          }
        });
      }
      if (unitName && sec.items) {
        sec.items.forEach((u, uIdx) => {
          if (u.name === unitName) {
            patch[`visibleSections[${sIdx}].items[${uIdx}].iconError`] = true;
          }
        });
      }
    });
    if (Object.keys(patch).length > 0) {
      this.setData(patch);
    }
  },

  openUnitDetail(e) {
    const unit = e.currentTarget.dataset.unit;
    if (!unit) return;
    if (unit.isMissing) {
      let content = `状态：未解锁\n等级：-`;
      if (unit.type === 'equipment' && unit.ownerHeroName) {
        content = `所属英雄：${translateItemName(unit.ownerHeroName)}\n状态：未解锁\n等级：-`;
      }
      wx.showModal({ title: unit.nameCn || unit.name, content, showCancel: false });
      return;
    }
    let content = `当前等级：${unit.level}\n最高等级：${unit.maxLevel || '-'}\n状态：${unit.isMax ? '已满级' : '差 ' + unit.diff + ' 级'}`;
    if (unit.type === 'equipment') {
      if (unit.ownerHeroName) content += `\n所属英雄：${translateItemName(unit.ownerHeroName)}`;
      content += `\n装备状态：${unit.isEquipped ? '已装备' : '未装备'}`;
    }
    wx.showModal({ title: unit.nameCn || unit.name, content, showCancel: false });
  },

  onRetry() {
    this.loadData({ playerTag: this.data.targetPlayerTag });
  },

  async onPullDownRefresh() {
    try {
      await iconService.forceRefreshManifest();

      // 清理过期图标缓存
      iconCacheService.forceCleanup();

      const player = this.data.playerProcessed;
      if (player && player.tag) {
        // 清除当前账号的 leagueHistory 缓存
        this.leagueHistoryCache = {};
        await this.loadPlayerFull(player.tag, { forceRefresh: true });
      } else {
        this.leagueHistoryCache = {};
        await this.loadData({ keepOld: true, forceRefresh: true, playerTag: this.data.targetPlayerTag });
      }
    } catch (e) {
      console.warn('[homeworld] pull refresh failed:', e);
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onShareAppMessage() {
    return { title: 'COC万能助手 - 主世界信息', path: '/pages/homeworld/index/index' };
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  }
});
