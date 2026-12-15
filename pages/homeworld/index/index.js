const { callApi } = require('../../../utils/api');
const cache = require('../../../utils/cache');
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
    'Giant Gauntlet', 'Spiky Ball', 'Snake Bracelet', 'Stick Horse'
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
    'Meteor Staff', 'Dark Crown'
  ],
  'Dragon Duke': [
    'Fire Heart', 'Stun Blaster', 'Flame Blower', 'Rocket Backpack', 'Electro Fangs'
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

const HOME_SPELL_NAMES = [
  'Lightning Spell', 'Healing Spell', 'Rage Spell', 'Jump Spell',
  'Freeze Spell', 'Poison Spell', 'Earthquake Spell', 'Haste Spell',
  'Clone Spell', 'Skeleton Spell', 'Bat Spell', 'Invisibility Spell',
  'Recall Spell', 'Overgrowth Spell', 'Revive Spell', 'Ice Block Spell',
  'Totem Spell', 'Angry Spell'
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
  return catalogNames.map(name => {
    const owned = ownedMap[name];
    const base = owned || { name, level: 0, maxLevel: 0, village: 'home' };
    const unit = normalizeUnit(base, type);
    unit.isOwned = !!owned;
    unit.isMissing = !owned;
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

  const sortedHeroNames = HOME_HERO_NAMES.slice().sort((a, b) => {
    return HERO_ORDER.indexOf(a) - HERO_ORDER.indexOf(b);
  });

  const ownedHeroesMap = buildOwnedMap(
    (player.heroes || []).filter(h => h.village === 'home' || !h.village)
  );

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

    const catalogNames = HERO_EQUIPMENT_CATALOG[heroName] || [];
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

  const ownedTroops = (player.troops || [])
    .filter(t => (t.village === 'home' || !t.village) && HOME_TROOP_NAMES.includes(t.name));
  const troops = buildCatalogUnits(HOME_TROOP_NAMES, ownedTroops, 'troop');
  sections.push({
    key: 'troops', title: '兵种',
    desc: `${troops.filter(t => t.isOwned).length}/${troops.length} 已解锁`,
    items: troops, progressText: `${troops.filter(t => t.isOwned && t.isMax).length}/${troops.filter(t => t.isOwned).length} 满级`,
    category: 'troops'
  });

  const ownedSpells = (player.spells || [])
    .filter(s => (s.village === 'home' || !s.village) && HOME_SPELL_NAMES.includes(s.name));
  const spells = buildCatalogUnits(HOME_SPELL_NAMES, ownedSpells, 'spell');
  sections.push({
    key: 'spells', title: '法术',
    desc: `${spells.filter(s => s.isOwned).length}/${spells.length} 已解锁`,
    items: spells, progressText: `${spells.filter(s => s.isOwned && s.isMax).length}/${spells.filter(s => s.isOwned).length} 满级`,
    category: 'spells'
  });

  const ownedSieges = (player.troops || [])
    .filter(t => (t.village === 'home' || !t.village) && HOME_SIEGE_NAMES.includes(t.name));
  const sieges = buildCatalogUnits(HOME_SIEGE_NAMES, ownedSieges, 'siege');
  sections.push({
    key: 'sieges', title: '攻城器械',
    desc: `${sieges.filter(s => s.isOwned).length}/${sieges.length} 已解锁`,
    items: sieges, progressText: `${sieges.filter(s => s.isOwned && s.isMax).length}/${sieges.filter(s => s.isOwned).length} 满级`,
    category: 'sieges'
  });

  const ownedPets = (player.troops || [])
    .filter(t => (t.village === 'home' || !t.village) && HOME_PET_NAMES.includes(t.name));
  const pets = buildCatalogUnits(HOME_PET_NAMES, ownedPets, 'pet');
  sections.push({
    key: 'pets', title: '宠物',
    desc: `${pets.filter(p => p.isOwned).length}/${pets.length} 已解锁`,
    items: pets, progressText: `${pets.filter(p => p.isOwned && p.isMax).length}/${pets.filter(p => p.isOwned).length} 满级`,
    category: 'pets'
  });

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
      { key: 'pets', name: '宠物' }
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
      const res = await callCloud('accountService', { action: 'listPlayers' });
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

      // 同步到本地缓存
      const defaultPlayerInfo = result.players.find(p => p.playerTag === defaultTag) || result.players[0];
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

    const { sections, summary } = buildHomeworldSections(player);
    const activeCategory = this.data.activeCategory || 'all';
    const visibleSections = this.getVisibleSections(sections, activeCategory);

    let leagueHistory = { items: [] };
    try {
      leagueHistory = await this.fetchLeagueHistory(player.tag || '');
    } catch (err) {
      console.warn('[homeworld] league history ignored:', err);
    }

    const topProfile = this.buildTopProfile(player, leagueHistory);

    this.setData({
      playerProcessed: player,
      sections, visibleSections, summary, topProfile,
      loading: false, error: ''
    });

    this.preloadVisibleIcons(visibleSections);
    this.schedulePreloadOtherCategoryIcons();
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
    const player = this.data.playerProcessed;
    const old = this.data.topProfile;
    if (!player || !old) return;

    const iconProfile = this.buildTopProfile(player, { items: [] });

    const nextRows = (old.rightLeagueRows || []).map(row => {
      const iconRow = (iconProfile.rightLeagueRows || []).find(r => r.key === row.key);
      return iconRow ? { ...row, iconUrl: iconRow.iconUrl } : row;
    });

    this.setData({
      topProfile: { ...old, townHallIconUrl: iconProfile.townHallIconUrl, rightLeagueRows: nextRows }
    });

    this.preloadVisibleIcons(this.data.visibleSections);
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
    const visibleSections = this.getVisibleSections(this.data.sections, key);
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
      const sections = this.data.sections.filter(s => s.category === categoryKey);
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

    const otherCategories = ['troops', 'spells', 'sieges', 'pets'];
    otherCategories.forEach((cat, i) => {
      const timer = setTimeout(() => this.preloadCategoryIcons(cat), 1200 + i * 1200);
      this.preloadTimers.push(timer);
    });
  },

  // ========== 事件 ==========

  onIconError(e) {
    const { unitName, heroName, equipmentName } = e.currentTarget.dataset;
    console.warn('[homeworld image error]', unitName || heroName || equipmentName);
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
    let content = `当前等级：${unit.level}\n最高等级：${unit.maxLevel || '-'}\n状态：${unit.isMax ? '满级 ✓' : '差 ' + unit.diff + ' 级'}`;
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
