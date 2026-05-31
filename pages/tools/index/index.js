// pages/tools/index/index.js
// COC 实用工具集

Page({
  data: {
    activeTab: 'army',
    // 军队计算器
    armyCamps: 0,       // 兵营数量
    armyCampLevel: 0,   // 兵营等级
    darkBarracks: 0,    // 暗黑兵营数量
    darkBarracksLevel: 0, // 暗黑兵营等级
    spellFactory: 0,    // 法术工厂等级
    darkSpellFactory: 0, // 暗黑法术工厂等级
    heroLevels: { bk: 0, aq: 0, gw: 0, rc: 0, sl: 0 },
    armyResult: null,

    // 升级时间计算器
    currentLevel: 1,
    targetLevel: 10,
    buildingType: 'townhall',
    timeResult: null,

    // 资源计算器
    resourceType: 'gold',
    currentAmount: 0,
    targetLevelRes: 10,
    resourceResult: null
  },

  onLoad() {
    this.setData({ activeTab: 'army' });
  },

  // ===== Tab 切换 =====
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
  },

  // ===== 军队容量计算器 =====
  onArmyInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = parseInt(e.detail.value) || 0;
    this.setData({ [field]: val });
  },

  onHeroInput(e) {
    const hero = e.currentTarget.dataset.hero;
    const val = parseInt(e.detail.value) || 0;
    const heroLevels = { ...this.data.heroLevels };
    heroLevels[hero] = val;
    this.setData({ heroLevels });
  },

  calcArmy() {
    const { armyCamps, armyCampLevel, darkBarracks, darkBarracksLevel, spellFactory, darkSpellFactory, heroLevels } = this.data;

    // 兵营容量 = 数量 × 每级容量
    const homeCampCapacity = [0, 20, 30, 35, 40, 45, 50, 55, 60, 70, 80, 100, 110, 120, 130];
    const darkCampCapacity = [0, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85];
    const spellCapacity = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28];
    const darkSpellCapacity = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14];
    const siegeCapacity = [0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5];

    const homeLevel = Math.min(armyCampLevel, homeCampCapacity.length - 1);
    const darkLevel = Math.min(darkBarracksLevel, darkCampCapacity.length - 1);
    const spellLevel = Math.min(spellFactory, spellCapacity.length - 1);
    const darkSpellLevel = Math.min(darkSpellFactory, darkSpellCapacity.length - 1);

    const homeArmy = armyCamps * (homeCampCapacity[homeLevel] || 0);
    const darkArmy = darkBarracks * (darkCampCapacity[darkLevel] || 0);
    const spells = spellCapacity[spellLevel] || 0;
    const darkSpells = darkSpellCapacity[darkSpellLevel] || 0;
    const siegeMachines = siegeCapacity[homeLevel] || 0;

    // 英雄占用容量（每个英雄占25单位）
    const activeHeroes = Object.values(heroLevels).filter(l => l > 0).length;
    const heroSpace = activeHeroes * 25;

    const totalArmy = homeArmy + darkArmy;
    const totalSpells = spells + darkSpells;
    const totalSpace = totalArmy + totalSpells + siegeMachines + heroSpace;

    this.setData({
      armyResult: {
        homeArmy,
        darkArmy,
        totalArmy,
        spells,
        darkSpells,
        totalSpells,
        siegeMachines,
        heroSpace,
        activeHeroes,
        totalSpace
      }
    });
  },

  // ===== 升级时间计算器 =====
  onTimeInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    if (field === 'buildingType') {
      this.setData({ buildingType: val });
    } else {
      this.setData({ [field]: parseInt(val) || 0 });
    }
  },

  calcTime() {
    const { currentLevel, targetLevel, buildingType } = this.data;
    if (currentLevel >= targetLevel) {
      this.setData({ timeResult: { error: '目标等级必须高于当前等级' } });
      return;
    }

    // 各建筑升级时间配置（秒）
    const buildingTimes = {
      townhall: [0, 0, 600, 3600, 14400, 28800, 43200, 86400, 172800, 259200, 432000, 604800, 864000, 1209600, 1728000],
      goldmine: [0, 60, 300, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600],
      elixircollector: [0, 60, 300, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600],
      darkelixirdrill: [0, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000],
      storage: [0, 300, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000],
      armycamp: [0, 300, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000],
      barrack: [0, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600],
      darkbarrack: [0, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000],
      spellfactory: [0, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600],
      darkspellfactory: [0, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000],
      lab: [0, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000],
      wall: [0, 60, 300, 600, 1200, 2400, 4800, 7200, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000],
      hero: [0, 14400, 28800, 432000, 604800, 864000, 1209600, 1728000, 2592000, 3456000, 4320000],
      pet: [0, 28800, 432000, 604800, 864000, 1209600, 1728000, 2592000, 3456000]
    };

    const times = buildingTimes[buildingType];
    if (!times) {
      this.setData({ timeResult: { error: '不支持的建筑类型' } });
      return;
    }

    let totalSeconds = 0;
    const details = [];
    const start = Math.max(0, currentLevel);
    const end = Math.min(targetLevel, times.length - 1);

    for (let i = start; i < end; i++) {
      const t = times[i + 1] || 0;
      totalSeconds += t;
      if (t > 0) {
        details.push({ level: i + 1, seconds: t, text: this.formatDuration(t) });
      }
    }

    this.setData({
      timeResult: {
        totalSeconds,
        totalText: this.formatDuration(totalSeconds),
        levelCount: end - start,
        details: details.slice(0, 20), // 最多显示20条
        hasMore: details.length > 20,
        buildingType
      }
    });
  },

  // ===== 资源计算器 =====
  onResourceInput(e) {
    const field = e.currentTarget.dataset.field;
    const val = e.detail.value;
    if (field === 'resourceType') {
      this.setData({ resourceType: val });
    } else {
      this.setData({ [field]: parseInt(val) || 0 });
    }
  },

  calcResource() {
    const { resourceType, currentAmount, targetLevelRes } = this.data;
    if (currentAmount >= targetLevelRes) {
      this.setData({ resourceResult: { error: '目标数量必须大于当前数量' } });
      return;
    }

    const diff = targetLevelRes - currentAmount;

    // 资源生产效率（每小时）
    const productionRates = {
      gold: { base: 1000, perLevel: 200 },
      elixir: { base: 1000, perLevel: 200 },
      darkelixir: { base: 50, perLevel: 10 },
      gems: { base: 0, perLevel: 0 }
    };

    const rate = productionRates[resourceType] || { base: 0, perLevel: 0 };
    const hourlyRate = rate.base + (rate.perLevel * currentAmount);
    const hoursNeeded = hourlyRate > 0 ? Math.ceil(diff / hourlyRate) : Infinity;

    this.setData({
      resourceResult: {
        diff,
        hourlyRate,
        hoursNeeded: hoursNeeded === Infinity ? '无法计算' : hoursNeeded,
        daysNeeded: hoursNeeded === Infinity ? '无法计算' : (hoursNeeded / 24).toFixed(1),
        currentAmount,
        targetLevelRes
      }
    });
  },

  // ===== 工具函数 =====
  formatDuration(seconds) {
    if (!seconds || seconds <= 0) return '0秒';
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    let result = '';
    if (d > 0) result += d + '天';
    if (h > 0) result += h + '小时';
    if (m > 0) result += m + '分';
    if (s > 0 && d === 0) result += s + '秒';
    return result || '0秒';
  }
});
