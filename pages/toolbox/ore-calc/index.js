const cocDomain = require('../../../utils/cache/domains/coc');
const bindingDomain = require('../../../utils/cache/domains/binding');
const cnStore = require('../../../utils/cnAccountStore');
const iconService = require('../../../utils/cocIconService');
const { translateItemName, formatNumber } = require('../../../utils/cocI18n');
const { DEFAULT_PLAYER } = require('../../../utils/storageKeys');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const oreData = require('../data/oreData');

const INVENTORY_KEY = 'coc_ore_inventory_v1';

const HERO_FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'Barbarian King', label: '蛮王' },
  { key: 'Archer Queen', label: '女王' },
  { key: 'Grand Warden', label: '咏王' },
  { key: 'Royal Champion', label: '闰土' },
  { key: 'Minion Prince', label: '亡灵王子' },
  { key: 'Dragon Duke', label: '龙公爵' }
];

Page({
  data: {
    themeStyle: '',
    loading: true,
    error: '',
    playerName: '',
    playerTag: '',
    boundPlayers: [],

    heroFilters: HERO_FILTERS,
    activeHero: 'all',

    // 装备列表（完整列表放实例属性避免重复 setData）
    visibleEquipment: [],
    selectedCount: 0,

    // 当前背包矿石
    ownedShiny: '',
    ownedGlowy: '',
    ownedStarry: '',

    // 收益设置
    starBonusPresets: oreData.STAR_BONUS_PRESETS,
    starBonusIndex: 0,
    warFreqPresets: oreData.WAR_FREQ_PRESETS,
    warFreqIndex: 0,
    showIncomePanel: false,

    // 汇总结果
    summary: {
      needShiny: '0',
      needGlowy: '0',
      needStarry: '0',
      deficitShiny: '0',
      deficitGlowy: '0',
      deficitStarry: '0',
      daysShiny: 0,
      daysGlowy: 0,
      daysStarry: 0,
      maxDaysText: '0 天',
      bottleneckText: '勾选装备开始计算'
    }
  },

  onLoad() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._loadInventory();
    this._initAccount();
  },

  onPullDownRefresh() {
    const done = () => wx.stopPullDownRefresh();
    if (this.data.playerTag) {
      this.loadPlayerEquipment(this.data.playerTag, this.data.playerName, true).finally(done);
    } else {
      this._initAccount();
      done();
    }
  },

  _loadInventory() {
    try {
      const saved = wx.getStorageSync(INVENTORY_KEY) || {};
      this.setData({
        ownedShiny: saved.shiny ? String(saved.shiny) : '',
        ownedGlowy: saved.glowy ? String(saved.glowy) : '',
        ownedStarry: saved.starry ? String(saved.starry) : '',
        starBonusIndex: Number.isInteger(saved.starBonusIndex) ? saved.starBonusIndex : 0,
        warFreqIndex: Number.isInteger(saved.warFreqIndex) ? saved.warFreqIndex : 0
      });
    } catch (e) {}
  },

  _saveInventory() {
    try {
      wx.setStorageSync(INVENTORY_KEY, {
        shiny: parseInt(this.data.ownedShiny, 10) || 0,
        glowy: parseInt(this.data.ownedGlowy, 10) || 0,
        starry: parseInt(this.data.ownedStarry, 10) || 0,
        starBonusIndex: this.data.starBonusIndex,
        warFreqIndex: this.data.warFreqIndex
      });
    } catch (e) {}
  },

  _initAccount() {
    const mergeAndLoad = (globalPlayers) => {
      const cnPlayers = cnStore.listAccounts();
      const merged = (globalPlayers || []).concat(cnPlayers);
      const localDef = wx.getStorageSync(DEFAULT_PLAYER) || {};
      const localTag = localDef && (localDef.playerTag || localDef.tag);
      const defPlayer = (localTag && merged.find(p => (p.playerTag || p.tag) === localTag))
        || merged.find(p => p.isDefault)
        || merged[0]
        || (localTag ? localDef : null);
      this.setData({ boundPlayers: merged });
      if (defPlayer && (defPlayer.playerTag || defPlayer.tag)) {
        this.loadPlayerEquipment(defPlayer.playerTag || defPlayer.tag, defPlayer.playerName || defPlayer.name || '');
      } else {
        this._buildManualCatalog();
      }
    };

    bindingDomain.getPlayers({ preferCache: true })
      .then((res) => mergeAndLoad((res && res.data) || []))
      .catch(() => mergeAndLoad([]));
  },

  switchPlayer(e) {
    const { tag, name } = e.currentTarget.dataset;
    if (!tag || tag === this.data.playerTag) return;
    this.loadPlayerEquipment(tag, name || '');
  },

  loadPlayerEquipment(tag, fallbackName, forceRefresh) {
    if (!forceRefresh || !this._allEquipment || !this._allEquipment.length) {
      this.setData({ loading: true, error: '', playerTag: tag, playerName: fallbackName || tag });
    } else {
      this.setData({ error: '', playerTag: tag, playerName: fallbackName || tag });
    }
    const applyEquipmentFromPlayer = (p) => {
      if (!p || !p.tag) {
        this._buildManualCatalog();
        return;
      }
      const rarityLabel = { legendary: '传奇', epic: '史诗', common: '普通' };
      const rarityOrder = { legendary: 0, epic: 1, common: 2 };
      const ownedList = (p.heroEquipment || []).filter(eq => eq.village === 'home' || !eq.village);
      const list = ownedList.map((eq) => {
        const meta = oreData.getEquipmentMeta(eq.name, eq.maxLevel);
        const maxLv = Math.max(Number(eq.maxLevel || 0), Number(meta.maxLevel || 0)) || 18;
        const curLv = Math.min(Number(eq.level || 1), maxLv);
        const isMaxed = curLv >= maxLv;
        const targetLv = maxLv;
        const cost = oreData.calcUpgradeOre(meta.rarity, curLv, targetLv);
        return {
          name: eq.name,
          nameCn: translateItemName(eq.name),
          hero: meta.hero || '',
          heroCn: meta.hero ? translateItemName(meta.hero) : '其他',
          rarity: meta.rarity,
          rarityText: rarityLabel[meta.rarity] || '普通',
          iconUrl: iconService.getEquipmentIcon(eq.name),
          currentLevel: curLv,
          targetLevel: targetLv,
          maxLevel: maxLv,
          isMaxed,
          selected: false,
          costShiny: cost.shiny,
          costGlowy: cost.glowy,
          costStarry: cost.starry
        };
      });

      // 未满级且传奇 > 史诗 > 普通优先排前面
      list.sort((a, b) => {
        if (a.isMaxed !== b.isMaxed) return a.isMaxed ? 1 : -1;
        const rDiff = (rarityOrder[a.rarity] ?? 2) - (rarityOrder[b.rarity] ?? 2);
        if (rDiff !== 0) return rDiff;
        return (b.maxLevel - b.currentLevel) - (a.maxLevel - a.currentLevel);
      });

      this._allEquipment = list;
      this.setData({
        loading: false,
        playerName: p.name || fallbackName || tag,
        playerTag: p.tag || tag
      }, () => {
        this._applyFilterAndRecalc();
      });
    };

    // 国服 JSON 账号直接从本地适配读取装备，避免误走国际服 API
    const cnAdapted = cnStore.isCnAccount(tag) ? cnStore.getAdaptedPlayer(tag) : null;
    if (cnAdapted) {
      applyEquipmentFromPlayer(cnAdapted);
      return Promise.resolve();
    }

    return cocDomain.getPlayerFull(tag, { preferCache: !forceRefresh, forceRefresh: !!forceRefresh })
      .then((res) => {
        const raw = (res && res.data) || {};
        const p = raw.data || raw.player || raw;
        applyEquipmentFromPlayer(p);
      })
      .catch(() => {
        this.setData({ loading: false, error: '读取账号装备失败，请重试' });
      });
  },

  _buildManualCatalog() {
    const metaMap = oreData.EQUIPMENT_META;
    const rarityLabel = { legendary: '传奇', epic: '史诗', common: '普通' };
    const list = Object.keys(metaMap).map((name) => {
      const meta = metaMap[name];
      const maxLv = meta.maxLevel || (meta.rarity === 'legendary' ? 33 : (meta.rarity === 'epic' ? 27 : 18));
      const cost = oreData.calcUpgradeOre(meta.rarity, 1, maxLv);
      return {
        name,
        nameCn: translateItemName(name),
        hero: meta.hero || '',
        heroCn: meta.hero ? translateItemName(meta.hero) : '其他',
        rarity: meta.rarity,
        rarityText: rarityLabel[meta.rarity] || '普通',
        iconUrl: iconService.getEquipmentIcon(name),
        currentLevel: 1,
        targetLevel: maxLv,
        maxLevel: maxLv,
        isMaxed: false,
        selected: false,
        costShiny: cost.shiny,
        costGlowy: cost.glowy,
        costStarry: cost.starry
      };
    });
    this._allEquipment = list;
    this.setData({
      loading: false,
      playerName: '模拟模式（未绑定）',
      playerTag: ''
    }, () => {
      this._applyFilterAndRecalc();
    });
  },

  noop() {},

  onRetry() {
    if (this.data.playerTag) {
      this.loadPlayerEquipment(this.data.playerTag, this.data.playerName);
    } else {
      this._initAccount();
    }
  },

  setHeroFilter(e) {
    haptics.tap();
    const key = e.currentTarget.dataset.key;
    this.setData({ activeHero: key }, () => this._applyFilterAndRecalc());
  },

  toggleIncomePanel() {
    haptics.tap();
    this.setData({ showIncomePanel: !this.data.showIncomePanel });
  },

  onOwnedInput(e) {
    const field = e.currentTarget.dataset.field;
    const cleaned = String(e.detail.value || '').replace(/[^\d]/g, '');
    this.setData({ [field]: cleaned }, () => {
      this._saveInventory();
      this._recalcSummary();
    });
  },

  onStarBonusChange(e) {
    this.setData({ starBonusIndex: Number(e.detail.value) || 0 }, () => {
      this._saveInventory();
      this._recalcSummary();
    });
  },

  onWarFreqChange(e) {
    this.setData({ warFreqIndex: Number(e.detail.value) || 0 }, () => {
      this._saveInventory();
      this._recalcSummary();
    });
  },

  toggleSelectEquipment(e) {
    haptics.tap();
    const name = e.currentTarget.dataset.name;
    this._allEquipment = (this._allEquipment || []).map((item) => {
      if (item.name !== name || item.isMaxed) return item;
      const nextSelected = !item.selected;
      const targetLevel = nextSelected && item.targetLevel <= item.currentLevel ? item.maxLevel : item.targetLevel;
      const cost = oreData.calcUpgradeOre(item.rarity, item.currentLevel, targetLevel);
      return {
        ...item,
        selected: nextSelected,
        targetLevel,
        costShiny: cost.shiny,
        costGlowy: cost.glowy,
        costStarry: cost.starry
      };
    });
    this._applyFilterAndRecalc();
  },

  stepTargetLevel(e) {
    haptics.tap();
    const { name, delta } = e.currentTarget.dataset;
    const step = Number(delta) || 0;
    this._allEquipment = (this._allEquipment || []).map((item) => {
      if (item.name !== name || item.isMaxed) return item;
      const minTarget = Math.min(item.maxLevel, item.currentLevel + 1);
      const nextTarget = Math.max(minTarget, Math.min(item.maxLevel, item.targetLevel + step));
      const cost = oreData.calcUpgradeOre(item.rarity, item.currentLevel, nextTarget);
      return {
        ...item,
        selected: true,
        targetLevel: nextTarget,
        costShiny: cost.shiny,
        costGlowy: cost.glowy,
        costStarry: cost.starry
      };
    });
    this._applyFilterAndRecalc();
  },

  selectAllUnmaxed() {
    haptics.tap();
    const activeHero = this.data.activeHero;
    this._allEquipment = (this._allEquipment || []).map((item) => {
      if (item.isMaxed) return item;
      if (activeHero !== 'all' && item.hero !== activeHero) return item;
      const cost = oreData.calcUpgradeOre(item.rarity, item.currentLevel, item.maxLevel);
      return {
        ...item,
        selected: true,
        targetLevel: item.maxLevel,
        costShiny: cost.shiny,
        costGlowy: cost.glowy,
        costStarry: cost.starry
      };
    });
    this._applyFilterAndRecalc();
  },

  clearSelection() {
    haptics.tap();
    this._allEquipment = (this._allEquipment || []).map(item => ({ ...item, selected: false }));
    this._applyFilterAndRecalc();
  },

  _applyFilterAndRecalc() {
    const activeHero = this.data.activeHero;
    const all = this._allEquipment || [];
    const visibleEquipment = activeHero === 'all'
      ? all
      : all.filter(item => item.hero === activeHero);
    const selectedCount = all.filter(item => item.selected).length;
    this.setData({ visibleEquipment, selectedCount });
    this._recalcSummary();
  },

  _recalcSummary() {
    const selected = (this._allEquipment || []).filter(item => item.selected && !item.isMaxed);
    let needShiny = 0, needGlowy = 0, needStarry = 0;
    selected.forEach((item) => {
      needShiny += item.costShiny;
      needGlowy += item.costGlowy;
      needStarry += item.costStarry;
    });

    const ownShiny = parseInt(this.data.ownedShiny, 10) || 0;
    const ownGlowy = parseInt(this.data.ownedGlowy, 10) || 0;
    const ownStarry = parseInt(this.data.ownedStarry, 10) || 0;

    const defShiny = Math.max(0, needShiny - ownShiny);
    const defGlowy = Math.max(0, needGlowy - ownGlowy);
    const defStarry = Math.max(0, needStarry - ownStarry);

    const starPreset = this.data.starBonusPresets[this.data.starBonusIndex] || this.data.starBonusPresets[0];
    const warPreset = this.data.warFreqPresets[this.data.warFreqIndex] || this.data.warFreqPresets[0];

    const dailyShiny = starPreset.shiny + warPreset.shiny;
    const dailyGlowy = starPreset.glowy + warPreset.glowy;
    const dailyStarry = starPreset.starry + warPreset.starry;

    const daysShiny = defShiny === 0 ? 0 : (dailyShiny > 0 ? Math.ceil(defShiny / dailyShiny) : -1);
    const daysGlowy = defGlowy === 0 ? 0 : (dailyGlowy > 0 ? Math.ceil(defGlowy / dailyGlowy) : -1);
    const daysStarry = defStarry === 0 ? 0 : (dailyStarry > 0 ? Math.ceil(defStarry / dailyStarry) : -1);

    let maxDaysText = '0 天';
    let bottleneckText = '勾选装备开始计算';

    if (selected.length > 0) {
      if (defShiny === 0 && defGlowy === 0 && defStarry === 0) {
        maxDaysText = '已足够';
        bottleneckText = '存矿已满足升级需求';
      } else if (daysStarry === -1) {
        maxDaysText = '缺星矿来源';
        bottleneckText = '需部落战或高段位获取星矿';
      } else {
        const candidates = [
          { name: '闪亮矿石', days: daysShiny },
          { name: '发光矿石', days: daysGlowy },
          { name: '星光矿石', days: daysStarry }
        ];
        candidates.sort((a, b) => b.days - a.days);
        const top = candidates[0];
        maxDaysText = top.days + ' 天';
        bottleneckText = `已选 ${selected.length} 件 · 瓶颈：${top.name}`;
      }
    }

    this.setData({
      summary: {
        needShiny: formatNumber(needShiny),
        needGlowy: formatNumber(needGlowy),
        needStarry: formatNumber(needStarry),
        deficitShiny: formatNumber(defShiny),
        deficitGlowy: formatNumber(defGlowy),
        deficitStarry: formatNumber(defStarry),
        daysShiny: daysShiny < 0 ? '-' : daysShiny,
        daysGlowy: daysGlowy < 0 ? '-' : daysGlowy,
        daysStarry: daysStarry < 0 ? '-' : daysStarry,
        maxDaysText,
        bottleneckText
      }
    });
  }
});
