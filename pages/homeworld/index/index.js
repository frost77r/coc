const cache = require('../../../utils/cache');
const {
  translateItemName, translateAchievementName, formatRole, formatNumber
} = require('../../../utils/cocI18n');

function isMaxed(item) { return item.level >= item.maxLevel; }

function normalizePlayerData(player) {
  if (!player) return null;

  const homeHeroes = (player.heroes || []).filter(h => h.village === 'home' || !h.village);
  const heroTotalLevel = homeHeroes.reduce((sum, h) => sum + (h.level || 0), 0);
  const heroMaxLevel = homeHeroes.reduce((sum, h) => sum + (h.maxLevel || 0), 0);

  const homeTroops = (player.troops || []).filter(t => t.village === 'home' || !t.village);
  const troopMaxCount = homeTroops.filter(isMaxed).length;
  const troopTotalCount = homeTroops.length;

  const homeSpells = (player.spells || []).filter(s => s.village === 'home' || !s.village);
  const spellMaxCount = homeSpells.filter(isMaxed).length;
  const spellTotalCount = homeSpells.length;

  const heroesByVillage = { home: [], builderBase: [] };
  (player.heroes || []).forEach(h => {
    const key = h.village === 'builderBase' ? 'builderBase' : 'home';
    heroesByVillage[key].push({
      ...h,
      nameText: translateItemName(h.name),
      isMaxed: isMaxed(h),
      gap: (h.maxLevel || 0) - (h.level || 0)
    });
  });

  const troopsByVillage = { home: [], builderBase: [] };
  const petsByVillage = { home: [], builderBase: [] };
  (player.troops || []).forEach(t => {
    const key = t.village === 'builderBase' ? 'builderBase' : 'home';
    // 过滤超级兵种（superTroopUnlocked 或 name 包含 "Super" 的）
    const isSuper = t.name && (t.name.includes('Super ') || t.superTroopUnlocked);
    if (isSuper) return;
    // 宠物单独分类（name 包含常见宠物关键词）
    const petNames = ['L.A.S.S.I', 'Mighty Yak', 'Electro Owl', 'Unicorn', 'Frosty', 'Diggy', 'Poison Lizard', 'Phoenix', 'Spirit Fox', 'Angel', 'Archer Queen', 'Goblin'];
    const isPet = petNames.some(p => t.name && t.name.includes(p));
    const item = {
      ...t,
      nameText: translateItemName(t.name),
      isMaxed: isMaxed(t),
      gap: (t.maxLevel || 0) - (t.level || 0)
    };
    if (isPet) {
      petsByVillage[key].push(item);
    } else {
      troopsByVillage[key].push(item);
    }
  });

  const spellsByVillage = { home: [], builderBase: [] };
  (player.spells || []).forEach(s => {
    const key = s.village === 'builderBase' ? 'builderBase' : 'home';
    spellsByVillage[key].push({
      ...s,
      nameText: translateItemName(s.name),
      isMaxed: isMaxed(s),
      gap: (s.maxLevel || 0) - (s.level || 0)
    });
  });

  const achievementsByVillage = { home: [], builderBase: [] };
  (player.achievements || []).forEach(a => {
    const key = a.village === 'builderBase' ? 'builderBase' : 'home';
    achievementsByVillage[key].push({
      ...a,
      nameText: translateAchievementName(a.name),
      starsText: a.stars > 0 ? '★'.repeat(a.stars) + '☆'.repeat(Math.max(0, 3 - a.stars)) : '☆☆☆',
      progress: a.target ? Math.min(Math.round((a.value || 0) / a.target * 100), 100) : 0
    });
  });

  const equipmentList = [];
  (player.heroes || []).forEach(h => {
    if (h.equipment && h.equipment.length > 0) {
      h.equipment.forEach(eq => {
        equipmentList.push({
          ...eq,
          village: h.village || 'home',
          heroName: h.name,
          heroNameText: translateItemName(h.name),
          nameText: translateItemName(eq.name),
          isMaxed: isMaxed(eq),
          gap: (eq.maxLevel || 0) - (eq.level || 0)
        });
      });
    }
  });

  // 覆盖兵种统计（已过滤超级兵种和宠物）
  const filteredTroopMaxCount = troopsByVillage.home.filter(isMaxed).length;
  const filteredTroopTotalCount = troopsByVillage.home.length;
  const petMaxCount = petsByVillage.home.filter(isMaxed).length;
  const petTotalCount = petsByVillage.home.length;

  return {
    ...player,
    heroTotalLevel, heroMaxLevel,
    troopMaxCount: filteredTroopMaxCount,
    troopTotalCount: filteredTroopTotalCount,
    spellMaxCount, spellTotalCount,
    petMaxCount, petTotalCount,
    heroesByVillage, troopsByVillage, spellsByVillage, petsByVillage,
    achievementsByVillage, equipmentList,
    roleText: formatRole(player.role),
    warStarsText: formatNumber(player.warStars)
  };
}

Page({
  data: {
    loading: true,
    error: '',
    playerProcessed: null,
    collapseHeroes: false,
    collapseEquipment: false,
    collapseTroops: false,
    collapsePets: false,
    collapseSpells: false,
    collapseAchievements: true
  },

  onLoad() { this.loadData(); },

  loadData() {
    this.setData({ loading: true, error: '' });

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
      fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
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
          if (expired.hit) { this.applyPlayer(expired.data); }
          else { this.setData({ error: result.message || '读取失败', loading: false }); }
        }
      },
      fail: () => {
        const expired = cache.getCache(cacheKey);
        if (expired.hit) { this.applyPlayer(expired.data); }
        else { this.setData({ error: '网络请求失败', loading: false }); }
      }
    });
  },

  applyPlayer(player) {
    if (!player) { this.setData({ error: '玩家数据为空', loading: false }); return; }
    const processed = normalizePlayerData(player);
    this.setData({ playerProcessed: processed, loading: false, error: '' });
  },

  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  onRetry() { this.loadData(); }
});
