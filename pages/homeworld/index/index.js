const cache = require('../../../utils/cache');
const { translateItemName, formatNumber, formatRole } = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');
const iconCacheService = require('../../../utils/iconCacheService');
const leagueStats = require('../../../utils/cocLeagueStats');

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
    'Frozen Arrow', 'Magic Mirror', 'Action Figure', 'Frost Flake'
  ],
  'Grand Warden': [
    'Eternal Tome', 'Life Gem', 'Healing Tome', 'Rage Gem',
    'Fireball', 'Heroic Torch', 'Lavaloon Puppet'
  ],
  'Royal Champion': [
    'Seeking Shield', 'Royal Gem', 'Hog Rider Puppet', 'Haste Vial',
    'Rocket Spear', 'Electro Boots'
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
  'Thrower', 'Furnace', 'Meteor Golem'
];

const HOME_SPELL_NAMES = [
  'Lightning Spell', 'Healing Spell', 'Rage Spell', 'Jump Spell',
  'Freeze Spell', 'Poison Spell', 'Earthquake Spell', 'Haste Spell',
  'Clone Spell', 'Skeleton Spell', 'Bat Spell', 'Invisibility Spell',
  'Recall Spell', 'Overgrowth Spell', 'Revive Spell', 'Ice Block Spell',
  'Totem Spell'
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

  // 英雄 / 装备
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

  // 兵种
  const ownedTroops = (player.troops || [])
    .filter(t => (t.village === 'home' || !t.village) && HOME_TROOP_NAMES.includes(t.name));
  const troops = buildCatalogUnits(HOME_TROOP_NAMES, ownedTroops, 'troop');
  sections.push({
    key: 'troops', title: '兵种',
    desc: `${troops.filter(t => t.isOwned).length}/${troops.length} 已解锁`,
    items: troops, progressText: `${troops.filter(t => t.isOwned && t.isMax).length}/${troops.filter(t => t.isOwned).length} 满级`,
    category: 'troops'
  });

  // 法术
  const ownedSpells = (player.spells || [])
    .filter(s => (s.village === 'home' || !s.village) && HOME_SPELL_NAMES.includes(s.name));
  const spells = buildCatalogUnits(HOME_SPELL_NAMES, ownedSpells, 'spell');
  sections.push({
    key: 'spells', title: '法术',
    desc: `${spells.filter(s => s.isOwned).length}/${spells.length} 已解锁`,
    items: spells, progressText: `${spells.filter(s => s.isOwned && s.isMax).length}/${spells.filter(s => s.isOwned).length} 满级`,
    category: 'spells'
  });

  // 攻城
  const ownedSieges = (player.troops || [])
    .filter(t => (t.village === 'home' || !t.village) && HOME_SIEGE_NAMES.includes(t.name));
  const sieges = buildCatalogUnits(HOME_SIEGE_NAMES, ownedSieges, 'siege');
  sections.push({
    key: 'sieges', title: '攻城器械',
    desc: `${sieges.filter(s => s.isOwned).length}/${sieges.length} 已解锁`,
    items: sieges, progressText: `${sieges.filter(s => s.isOwned && s.isMax).length}/${sieges.filter(s => s.isOwned).length} 满级`,
    category: 'sieges'
  });

  // 宠物
  const ownedPets = (player.troops || [])
    .filter(t => (t.village === 'home' || !t.village) && HOME_PET_NAMES.includes(t.name));
  const pets = buildCatalogUnits(HOME_PET_NAMES, ownedPets, 'pet');
  sections.push({
    key: 'pets', title: '宠物',
    desc: `${pets.filter(p => p.isOwned).length}/${pets.length} 已解锁`,
    items: pets, progressText: `${pets.filter(p => p.isOwned && p.isMax).length}/${pets.filter(p => p.isOwned).length} 满级`,
    category: 'pets'
  });

  // 汇总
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
    topProfile: null,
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

  iconPreloadToken: 0,

  onLoad() {
    if (iconService.onManifestUpdated) {
      this.offIconManifestUpdated = iconService.onManifestUpdated(() => {
        if (this.data.playerProcessed) {
          this.applyPlayer(this.data.playerProcessed);
        }
      });
    }
    this.loadData();
  },

  onUnload() {
    if (this.offIconManifestUpdated) {
      this.offIconManifestUpdated();
      this.offIconManifestUpdated = null;
    }
  },

  async loadData() {
    this.setData({ loading: true, error: '' });
    try {
      await iconService.initIconManifest({ backgroundRefresh: true });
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
          if (expired.hit) this.applyPlayer(expired.data);
          else this.setData({ error: result.message || '读取失败', loading: false });
        }
      },
      fail: () => {
        const expired = cache.getCache(cacheKey);
        if (expired.hit) this.applyPlayer(expired.data);
        else this.setData({ error: '网络请求失败', loading: false });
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
      townHallIconUrl: iconService.getTownHallIcon(player.townHallLevel),
      sections, visibleSections, summary,
      loading: false, error: ''
    });

    this.preloadVisibleIcons(visibleSections);
    this.loadLeagueHistoryAndBuildTopProfile(player);

    // 空闲预加载其他分类
    const otherCategories = ['troops', 'spells', 'sieges', 'pets'];
    otherCategories.forEach((cat, i) => {
      setTimeout(() => this.preloadCategoryIcons(cat), 1200 + i * 1200);
    });
  },

  async loadLeagueHistoryAndBuildTopProfile(player) {
    const playerTag = player.tag || '';
    let leagueHistory = { items: [] };

    try {
      const res = await wx.cloud.callFunction({
        name: 'cocApiService',
        data: { action: 'getPlayerLeagueHistory', playerTag }
      });
      const result = res.result || {};
      if (result.ok && result.data) {
        leagueHistory = result.data;
      }
    } catch (err) {
      console.warn('[homeworld] load league history failed:', err);
    }

    const topSummary = leagueStats.buildTopLeagueSummary(player, leagueHistory);

    const townHallLevel = player.townHallLevel || 0;
    const townHallIconUrl = iconService.getTownHallIcon
      ? iconService.getTownHallIcon(townHallLevel) : '';

    const leagueTierIconUrl =
      player.leagueTier &&
      player.leagueTier.iconUrls &&
      (player.leagueTier.iconUrls.tiny || player.leagueTier.iconUrls.small || player.leagueTier.iconUrls.large) || '';

    const oldLeagueIconUrl =
      player.league &&
      player.league.iconUrls &&
      (player.league.iconUrls.tiny || player.league.iconUrls.small || player.league.iconUrls.medium) || leagueTierIconUrl || '';

    const roleText = formatRole(player.role);
    const validRoleText = roleText && roleText !== '未知' ? roleText : '';

    const topProfile = {
      name: player.name || '未知玩家',
      tag: player.tag || '',
      expLevel: player.expLevel || 0,
      roleText: validRoleText,
      townHallLevel,
      townHallIconUrl,
      rightLeagueRows: [
        {
          key: 'current',
          iconUrl: leagueTierIconUrl,
          title: '当前段位',
          primary: topSummary.tierName || '暂无',
          value: topSummary.currentSeasonText || '暂无',
          desc: topSummary.currentSeasonText ? '当前赛季杯数' : '暂无当前赛季记录'
        },
        {
          key: 'newBest',
          iconUrl: leagueTierIconUrl,
          title: '新赛季最佳',
          primary: topSummary.bestNewPlacement ? `第 ${topSummary.bestNewPlacement} 名` : '新排位历史',
          value: topSummary.bestNewSeasonText || '暂无',
          desc: topSummary.bestNewLeagueTierId ? `段位ID ${topSummary.bestNewLeagueTierId}` : '新排位历史'
        },
        {
          key: 'oldBest',
          iconUrl: oldLeagueIconUrl,
          title: '旧赛季最佳',
          primary: topSummary.oldBestRank ? `第 ${topSummary.oldBestRank} 名` : '旧杯数历史',
          value: topSummary.oldBestText || '暂无',
          desc: topSummary.oldBestRank ? `第 ${topSummary.oldBestRank} 名` : '旧杯数历史'
        }
      ]
    };

    this.setData({ topProfile });
  },

  setCategory(e) {
    const key = e.currentTarget.dataset.key;
    const visibleSections = key === 'all'
      ? this.data.sections
      : this.data.sections.filter(s => s.category === key);

    this.setData({ activeCategory: key, visibleSections });
    this.preloadVisibleIcons(visibleSections);
  },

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

      const patched = this.replaceIconUrls(this.data.sections, cachedMap);
      const patchedVisible = this.replaceIconUrls(visibleSections, cachedMap);
      this.setData({ sections: patched, visibleSections: patchedVisible });
    } catch (err) {
      console.warn('[homeworld] preload icons failed:', err);
    }
  },

  // 仅预加载分类图标，不更新 visibleSections
  async preloadCategoryIcons(categoryKey) {
    try {
      const sections = this.data.sections.filter(s => s.category === categoryKey);
      const urls = this.collectIconUrls(sections);
      if (urls.length === 0) return;

      const manifestVersion = iconService.getManifestVersion ? iconService.getManifestVersion() : '';
      await iconCacheService.preloadIcons(urls, { version: manifestVersion });
    } catch (e) {
      // 静默失败
    }
  },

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

  onRetry() { this.loadData(); },

  async onPullDownRefresh() {
    try {
      await iconService.forceRefreshManifest();
      if (this.data.playerProcessed) this.applyPlayer(this.data.playerProcessed);
      else await this.loadData();
    } catch (e) {
      console.warn('[homeworld] force refresh manifest failed:', e);
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onShareAppMessage() {
    return { title: 'COC万能助手 - 主世界信息', path: '/pages/homeworld/index/index' };
  }
});
