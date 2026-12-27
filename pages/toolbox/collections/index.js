const catalog = require('../data/collectionsMeta');
const { DEFAULT_PLAYER, VILLAGE_EXPORT_PREFIX } = require('../../../utils/storageKeys');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const cnStore = require('../../../utils/cnAccountStore');
const haptics = require('../../../utils/haptics');

const FIELD_MAP = { skins: ['skins', 'skins2'], sceneries: ['sceneries', 'sceneries2'], decorations: ['decos', 'decos2'], obstacles: ['obstacles', 'obstacles2'], house_parts: ['house_parts'], emotes: ['emotes'] };
const CN_THRESHOLDS = { skins: 52000400, sceneries: 60000500, decorations: 18000250 };
function tagStorage(tag) { const n = villageJsonAdapter.normalizeTag(tag); return n ? VILLAGE_EXPORT_PREFIX + n.replace(/^#/, '') : ''; }
function idsFrom(raw, category) {
  const ids = new Set(), quantities = {};
  (FIELD_MAP[category.key] || []).forEach(field => (Array.isArray(raw[field]) ? raw[field] : []).forEach(entry => {
    const value = entry && typeof entry === 'object' ? (entry.data != null ? entry.data : entry.id) : entry;
    if (value != null) { const id = String(value); ids.add(id); quantities[id] = (quantities[id] || 0) + Math.max(1, Number(entry && entry.cnt || 1)); }
  }));
  return { ids, quantities };
}
Page({
  data: { categoryTabs: catalog.categories, categories: [], categoryKey: 'all', onlyOwned: false, region: 'global', ownedCount: 0, totalCount: 0, rate: 0, accountLabel: '', hasImport: false },
  onShow() { this.loadCatalog(); },
  loadCatalog() {
    let raw = null, label = '';
    try {
      const player = wx.getStorageSync(DEFAULT_PLAYER) || {};
      const tag = villageJsonAdapter.normalizeTag(player.playerTag || player.tag);
      const isCn = !!(player.isCn || player.region === 'cn' || (tag && cnStore.isCnAccount(tag)));
      label = tag ? ((isCn ? '国服' : '国际服') + ' · ' + (player.playerName || player.name || tag)) : '';
      if (isCn && tag) raw = cnStore.getRawJson(tag);
      if (!raw && tag) raw = wx.getStorageSync(tagStorage(tag));
      if (!raw) { const legacy = wx.getStorageSync('coc_village_export_v1'); if (legacy && typeof legacy === 'object') raw = legacy; }
    } catch (e) {}
    const source = catalog.categories.map(cat => {
      const collection = raw ? idsFrom(raw, cat) : { ids: new Set(), quantities: {} };
      const items = cat.items.map(item => {
        const exclusive = !!(CN_THRESHOLDS[cat.key] && Number(item.id) >= CN_THRESHOLDS[cat.key]);
        return { ...item, title: exclusive ? ('国服专属 #' + item.id) : (item.cn || item.name), owned: collection.ids.has(item.id), quantity: collection.quantities[item.id] || 0, exclusive };
      });
      if (this.data.region === 'cn' && raw && CN_THRESHOLDS[cat.key]) {
        const existing = new Set(items.map(item => item.id));
        collection.ids.forEach(id => {
          if (Number(id) >= CN_THRESHOLDS[cat.key] && !existing.has(id)) items.push({ id, name: '', cn: '', img: '', title: '国服专属 #' + id, owned: true, quantity: collection.quantities[id] || 1, exclusive: true });
        });
      }
      return { ...cat, items };
    });
    this._catalogSource = source;
    this._applyFilters(label, !!raw);
  },
  _applyFilters(label, hasImport) {
    const categories = (this._catalogSource || []).map(cat => ({
      ...cat,
      items: cat.items
        .filter(item => this.data.region !== 'global' || !item.exclusive)
        .filter(item => !this.data.onlyOwned || item.owned)
    })).filter(cat => this.data.categoryKey === 'all' || cat.key === this.data.categoryKey);
    const countCategories = (this._catalogSource || []).map(cat => ({
      ...cat,
      items: cat.items.filter(item => this.data.region !== 'global' || !item.exclusive)
    })).filter(cat => this.data.categoryKey === 'all' || cat.key === this.data.categoryKey);
    let totalCount = 0, ownedCount = 0;
    countCategories.forEach(cat => cat.items.forEach(item => { totalCount++; if (item.owned) ownedCount++; }));
    this.setData({ categories, accountLabel: label || '', hasImport, totalCount, ownedCount, rate: totalCount ? Math.round(ownedCount * 100 / totalCount) : 0 });
  },
  onSelectCategory(e) { haptics.tap(); this.setData({ categoryKey: e.currentTarget.dataset.key }, () => this._applyFilters(this.data.accountLabel, this.data.hasImport)); },
  onToggleOwned() { haptics.tap(); this.setData({ onlyOwned: !this.data.onlyOwned }, () => this._applyFilters(this.data.accountLabel, this.data.hasImport)); },
  onToggleRegion() { haptics.tap(); this.setData({ region: this.data.region === 'global' ? 'cn' : 'global' }, () => this.loadCatalog()); },
  onImport() { wx.navigateTo({ url: '/pages/toolbox/village-progress/index' }); }
});
