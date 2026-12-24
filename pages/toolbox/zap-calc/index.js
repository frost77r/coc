const cocDomain = require('../../../utils/cache/domains/coc');
const bindingDomain = require('../../../utils/cache/domains/binding');
const iconService = require('../../../utils/cocIconService');
const { DEFAULT_PLAYER } = require('../../../utils/storageKeys');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const zapData = require('../data/zapData');

const TH_PRESETS = [19, 18, 17, 16, 15, 14, 13];
const DEF_CATEGORIES = [
  { key: 'all', label: '全部' },
  { key: 'core', label: '核心防御' },
  { key: 'merged', label: '合并/高本' },
  { key: 'other', label: '城堡' }
];

function getMaxLevelForTh(def, th) {
  if (!def || !def.levels || !def.levels.length) return null;
  let picked = null;
  for (let i = 0; i < def.levels.length; i++) {
    if (def.levels[i].th <= th) {
      picked = def.levels[i];
    }
  }
  return picked || def.levels[0];
}

Page({
  data: {
    themeStyle: '',
    mode: 'zap', // 'zap' | 'fireball'
    syncing: false,
    syncedPlayerName: '',
    syncedPlayerTag: '',
    boundPlayers: [],

    // 图标
    lightningIcon: '',
    eqIcon: '',
    fireballIcon: '',

    // 法术与装备等级
    lightningLv: 14,
    lightningDmg: 760,
    maxLightningLv: zapData.LIGHTNING_LEVELS.length,
    eqLv: 8,
    eqPct: 29,
    eqRadius: 4.7,
    maxEqLv: zapData.EARTHQUAKE_LEVELS.length,
    fireballLv: 27,
    fireballDmg: 4100,
    maxFireballLv: zapData.FIREBALL_DAMAGE.length,

    // 目标防御与大本预设
    thPresets: TH_PRESETS,
    activeTh: 19,
    categories: DEF_CATEGORIES,
    activeCategory: 'all',

    defenseList: [],
    selectedDefName: 'Air Defense',
    selectedDefCn: '防空火箭',
    selectedDefLv: 17,
    selectedDefMinLv: 1,
    selectedDefMaxLv: 17,
    selectedDefHp: 2150,
    selectedDefUnlockTh: 19,

    // 计算方案与速查表
    plans: [],
    bestPlan: null,
    quickTable: []
  },

  onLoad() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._syncIcons();
    this._recomputeAll();
    this._loadBoundPlayers();
  },

  _syncIcons() {
    this.setData({
      lightningIcon: iconService.getSpellIcon('Lightning Spell'),
      eqIcon: iconService.getSpellIcon('Earthquake Spell'),
      fireballIcon: iconService.getEquipmentIcon('Fireball')
    });
  },

  async _loadBoundPlayers() {
    try {
      const def = wx.getStorageSync(DEFAULT_PLAYER) || null;
      const listRes = await bindingDomain.getPlayers({ preferCache: true }).catch(() => null);
      const players = (listRes && Array.isArray(listRes.data)) ? listRes.data : [];
      const defFromList = players.find(p => p && p.isDefault) || players[0] || null;
      const targetTag = (def && (def.playerTag || def.tag)) || (defFromList && (defFromList.playerTag || defFromList.tag)) || '';
      this.setData({ boundPlayers: players });
      if (targetTag) {
        this._syncFromPlayer(targetTag, false);
      }
    } catch (e) {}
  },

  async _syncFromPlayer(tag, showToast) {
    if (!tag || this.data.syncing) return;
    this.setData({ syncing: true });
    try {
      const res = await cocDomain.getPlayerFull(tag, { preferCache: true });
      const raw = (res && res.data) || {};
      const player = raw.data || raw.player || raw;
      if (!player || !player.tag) {
        this.setData({ syncing: false });
        return;
      }
      const spells = Array.isArray(player.spells) ? player.spells : [];
      const equips = Array.isArray(player.heroEquipment) ? player.heroEquipment : [];

      const lSpell = spells.find(s => s && s.name === 'Lightning Spell');
      const eSpell = spells.find(s => s && s.name === 'Earthquake Spell');
      const fbEquip = equips.find(e => e && e.name === 'Fireball');

      const updates = {
        syncing: false,
        syncedPlayerName: player.name || tag,
        syncedPlayerTag: player.tag || tag
      };
      if (lSpell && lSpell.level) {
        updates.lightningLv = Math.max(1, Math.min(zapData.LIGHTNING_LEVELS.length, lSpell.level));
      }
      if (eSpell && eSpell.level) {
        updates.eqLv = Math.max(1, Math.min(zapData.EARTHQUAKE_LEVELS.length, eSpell.level));
      }
      if (fbEquip && fbEquip.level) {
        updates.fireballLv = Math.max(1, Math.min(zapData.FIREBALL_DAMAGE.length, fbEquip.level));
      }
      if (player.townHallLevel && TH_PRESETS.indexOf(player.townHallLevel) !== -1) {
        updates.activeTh = player.townHallLevel;
      }

      this.setData(updates, () => {
        this._applyThToSelectedDef(this.data.activeTh);
      });
      if (showToast) {
        wx.showToast({ title: '已同步账号法术与火球等级', icon: 'none' });
      }
    } catch (e) {
      this.setData({ syncing: false });
      if (showToast) {
        wx.showToast({ title: '同步失败，可手动调整等级', icon: 'none' });
      }
    }
  },

  onSwitchPlayer() {
    const players = this.data.boundPlayers || [];
    if (players.length === 0) {
      wx.showToast({ title: '暂未绑定账号，可手动调节等级', icon: 'none' });
      return;
    }
    const items = players.map(p => (p.playerName || p.name || p.playerTag) + ' (' + (p.playerTag || p.tag) + ')');
    wx.showActionSheet({
      itemList: items.slice(0, 6),
      success: (res) => {
        const picked = players[res.tapIndex];
        if (picked) {
          this._syncFromPlayer(picked.playerTag || picked.tag, true);
        }
      }
    });
  },

  onSelectMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (!mode || mode === this.data.mode) return;
    haptics.tap();
    this.setData({ mode }, () => this._recomputeAll());
  },

  onStepLightning(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const next = Math.max(1, Math.min(this.data.maxLightningLv, this.data.lightningLv + delta));
    if (next === this.data.lightningLv) return;
    haptics.tap();
    this.setData({ lightningLv: next }, () => this._recomputeAll());
  },

  onStepEq(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const next = Math.max(1, Math.min(this.data.maxEqLv, this.data.eqLv + delta));
    if (next === this.data.eqLv) return;
    haptics.tap();
    this.setData({ eqLv: next }, () => this._recomputeAll());
  },

  onStepFireball(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const next = Math.max(1, Math.min(this.data.maxFireballLv, this.data.fireballLv + delta));
    if (next === this.data.fireballLv) return;
    haptics.tap();
    this.setData({ fireballLv: next }, () => this._recomputeAll());
  },

  onSelectTh(e) {
    const th = Number(e.currentTarget.dataset.th);
    if (!th || th === this.data.activeTh) return;
    haptics.tap();
    this._applyThToSelectedDef(th);
  },

  _applyThToSelectedDef(th) {
    const def = zapData.DEFENSES.find(d => d.name === this.data.selectedDefName) || zapData.DEFENSES[0];
    const lvObj = getMaxLevelForTh(def, th);
    this.setData({
      activeTh: th,
      selectedDefLv: lvObj ? lvObj.level : def.levels[def.levels.length - 1].level
    }, () => this._recomputeAll());
  },

  onSelectCategory(e) {
    const cat = e.currentTarget.dataset.cat;
    if (!cat || cat === this.data.activeCategory) return;
    haptics.tap();
    this.setData({ activeCategory: cat }, () => this._recomputeAll());
  },

  onSelectDefense(e) {
    const name = e.currentTarget.dataset.name;
    const def = zapData.DEFENSES.find(d => d.name === name);
    if (!def) return;
    haptics.tap();
    const lvObj = getMaxLevelForTh(def, this.data.activeTh);
    this.setData({
      selectedDefName: def.name,
      selectedDefLv: lvObj ? lvObj.level : def.levels[def.levels.length - 1].level
    }, () => this._recomputeAll());
  },

  onStepDefenseLv(e) {
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const def = zapData.DEFENSES.find(d => d.name === this.data.selectedDefName);
    if (!def) return;
    const minLv = def.levels[0].level;
    const maxLv = def.levels[def.levels.length - 1].level;
    const next = Math.max(minLv, Math.min(maxLv, this.data.selectedDefLv + delta));
    if (next === this.data.selectedDefLv) return;
    haptics.tap();
    this.setData({ selectedDefLv: next }, () => this._recomputeAll());
  },

  _recomputeAll() {
    const lObj = zapData.LIGHTNING_LEVELS[this.data.lightningLv - 1] || zapData.LIGHTNING_LEVELS[zapData.LIGHTNING_LEVELS.length - 1];
    const eObj = zapData.EARTHQUAKE_LEVELS[this.data.eqLv - 1] || zapData.EARTHQUAKE_LEVELS[zapData.EARTHQUAKE_LEVELS.length - 1];
    const fbDmg = zapData.FIREBALL_DAMAGE[this.data.fireballLv - 1] || zapData.FIREBALL_DAMAGE[zapData.FIREBALL_DAMAGE.length - 1];

    const lightningDmg = lObj.damage;
    const eqPct = eObj.pct;
    const eqRadius = eObj.radius;
    const th = this.data.activeTh;
    const mode = this.data.mode;
    const activeCat = this.data.activeCategory;

    // 防御卡片列表
    const defenseList = zapData.DEFENSES
      .filter(d => activeCat === 'all' || d.category === activeCat)
      .map(d => {
        const thLv = getMaxLevelForTh(d, th);
        const unlocked = d.levels[0].th <= th;
        return {
          name: d.name,
          nameCn: d.nameCn,
          category: d.category,
          level: thLv ? thLv.level : d.levels[0].level,
          hp: thLv ? thLv.hp : d.levels[0].hp,
          unlocked,
          minTh: d.levels[0].th,
          selected: d.name === this.data.selectedDefName
        };
      });

    // 当前选中防御详情
    const def = zapData.DEFENSES.find(d => d.name === this.data.selectedDefName) || zapData.DEFENSES[0];
    const lvEntry = def.levels.find(l => l.level === this.data.selectedDefLv) || def.levels[def.levels.length - 1];
    const hp = lvEntry.hp;

    const plans = mode === 'zap'
      ? zapData.calcZapPlans(hp, lightningDmg, eqPct)
      : zapData.calcFireballPlans(hp, fbDmg, lightningDmg, eqPct);

    const formattedPlans = plans.map((p, idx) => ({
      ...p,
      isBest: idx === 0,
      spaceCost: mode === 'zap' ? p.totalSpace : p.spellSpace,
      detailText: mode === 'zap'
        ? (p.eq > 0 ? ('地震 ' + p.eqDmg + ' + 闪电 ' + p.zapDmg) : ('纯闪电 ' + p.zapDmg))
        : ('火球 ' + p.fireballDmg + (p.eq > 0 ? (' + 地震 ' + p.eqDmg) : '') + (p.extraZaps > 0 ? (' + 闪电 ' + (p.extraZaps * lightningDmg)) : ''))
    }));

    // 当前大本全防御速查表
    const quickTable = zapData.DEFENSES
      .filter(d => d.levels[0].th <= th)
      .map(d => {
        const thLv = getMaxLevelForTh(d, th);
        const list = mode === 'zap'
          ? zapData.calcZapPlans(thLv.hp, lightningDmg, eqPct)
          : zapData.calcFireballPlans(thLv.hp, fbDmg, lightningDmg, eqPct);
        const best = list[0];
        return {
          name: d.name,
          nameCn: d.nameCn,
          level: thLv.level,
          hp: thLv.hp,
          bestLabel: best ? best.label : '-',
          spaceCost: best ? (mode === 'zap' ? best.totalSpace : best.spellSpace) : 0,
          overkill: best ? best.overkill : 0,
          isOneShot: !!(best && best.isOneShot)
        };
      });

    this.setData({
      lightningDmg,
      eqPct,
      eqRadius,
      fireballDmg: fbDmg,
      defenseList,
      selectedDefCn: def.nameCn,
      selectedDefLv: lvEntry.level,
      selectedDefMinLv: def.levels[0].level,
      selectedDefMaxLv: def.levels[def.levels.length - 1].level,
      selectedDefHp: hp,
      selectedDefUnlockTh: lvEntry.th,
      plans: formattedPlans,
      bestPlan: formattedPlans[0] || null,
      quickTable
    });
  },

  onTapQuickRow(e) {
    const name = e.currentTarget.dataset.name;
    const def = zapData.DEFENSES.find(d => d.name === name);
    if (!def) return;
    const lvObj = getMaxLevelForTh(def, this.data.activeTh);
    this.setData({
      selectedDefName: def.name,
      selectedDefLv: lvObj ? lvObj.level : def.levels[def.levels.length - 1].level
    }, () => {
      this._recomputeAll();
      wx.pageScrollTo({ scrollTop: 0, duration: 220 });
    });
  }
});
