const cache = require('../../../utils/cache');
const { translateItemName, formatNumber } = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');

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

  // 生成短名称（取前2个字符）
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

function buildHomeworldSections(player) {
  if (!player) return { sections: [], summary: {} };

  const sections = [];

  // 英雄
  const heroes = (player.heroes || [])
    .filter(h => h.village === 'home' || !h.village)
    .map(h => normalizeUnit(h, 'hero'));

  if (heroes.length > 0) {
    const maxCount = heroes.filter(h => h.isMax).length;
    sections.push({
      key: 'heroes',
      title: '英雄',
      desc: '主村英雄等级',
      items: heroes,
      progressText: `${maxCount}/${heroes.length} 满级`,
      category: 'heroes'
    });
  }

  // 英雄装备
  const equipment = [];
  (player.heroes || []).forEach(h => {
    if (h.village !== 'home' && h.village) return;
    if (h.equipment && h.equipment.length > 0) {
      h.equipment.forEach(eq => {
        equipment.push({
          ...eq,
          heroName: h.name
        });
      });
    }
  });

  const equipmentUnits = equipment.map(e => normalizeUnit(e, 'equipment'));
  if (equipmentUnits.length > 0) {
    const maxCount = equipmentUnits.filter(e => e.isMax).length;
    sections.push({
      key: 'equipment',
      title: '英雄装备',
      desc: '装备等级进度',
      items: equipmentUnits,
      progressText: `${maxCount}/${equipmentUnits.length} 满级`,
      category: 'equipment'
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
    .filter(t => petNames.includes(t.name))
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
  const heroTotalLevel = heroes.reduce((sum, h) => sum + h.level, 0);
  const heroMaxLevel = heroes.reduce((sum, h) => sum + h.maxLevel, 0);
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
      { key: 'equipment', name: '装备' },
      { key: 'troops', name: '兵种' },
      { key: 'spells', name: '法术' },
      { key: 'sieges', name: '攻城' },
      { key: 'pets', name: '宠物' }
    ],
    activeCategory: 'all'
  },

  onLoad() {
    this.loadData();
  },

  loadData() {
    this.setData({ loading: true, error: '' });

    // 初始化图标服务
    iconService.initIconManifest();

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

    this.setData({
      playerProcessed: player,
      sections,
      visibleSections: sections,
      summary,
      loading: false,
      error: ''
    });
  },

  // 切换分类
  setCategory(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeCategory: key });
    this.updateVisibleSections();
  },

  // 更新可见分组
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

  // 打开单位详情
  openUnitDetail(e) {
    const unit = e.currentTarget.dataset.unit;
    if (!unit) return;

    const status = unit.isMax ? '满级 ✓' : `差 ${unit.diff} 级`;
    wx.showModal({
      title: unit.nameCn || unit.name,
      content: `当前等级：${unit.level}\n最高等级：${unit.maxLevel || '-'}\n状态：${status}`,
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
