'use strict';

const catalog = require('../data/collectionsMeta');
const { DEFAULT_PLAYER, VILLAGE_EXPORT_PREFIX } = require('../../../utils/storageKeys');
const villageJsonAdapter = require('../../../utils/villageJsonAdapter');
const cnStore = require('../../../utils/cnAccountStore');
const iconService = require('../../../utils/cocIconService');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');

const ICON_BASE = 'https://api.frost77r.cn/icons/';
const CK_BASE = 'https://assets.clashk.ing/';
const PAGE_SIZE = 48;

const FIELD_MAP = {
  skins: ['skins', 'skins2'],
  sceneries: ['sceneries', 'sceneries2'],
  decorations: ['decos', 'decos2'],
  obstacles: ['obstacles', 'obstacles2'],
  house_parts: ['house_parts'],
  emotes: ['emotes']
};

const CN_THRESHOLDS = {
  skins: 52000400,
  sceneries: 60000500,
  decorations: 18000250
};

const TIER_MAP = {
  Legendary: { label: '传奇', cls: 'legendary' },
  Gold: { label: '金票', cls: 'gold' }
};

function tagStorage(tag) {
  const n = villageJsonAdapter.normalizeTag(tag);
  return n ? VILLAGE_EXPORT_PREFIX + n.replace(/^#/, '') : '';
}

function idsFrom(raw, category) {
  const ids = new Set();
  const quantities = {};
  (FIELD_MAP[category.key] || []).forEach(field => {
    const arr = Array.isArray(raw[field]) ? raw[field] : [];
    arr.forEach(entry => {
      const value = entry && typeof entry === 'object'
        ? (entry.data != null ? entry.data : entry.id)
        : entry;
      if (value != null) {
        let num = Number(value);
        if (category.key === 'emotes' && num >= 240000000 && num < 240001000) {
          num -= 114000000;
        }
        const id = String(num);
        ids.add(id);
        quantities[id] = (quantities[id] || 0) + Math.max(1, Number((entry && entry.cnt) || 1));
      }
    });
  });
  return { ids, quantities };
}

Page({
  data: {
    themeStyle: '',
    heroIconUrl: '',
    categoryTabs: [],
    categories: [],
    categoryKey: 'all',
    searchQuery: '',
    onlyOwned: false,
    ownedFirst: true,
    region: 'global',
    isAccountCn: false,
    ownedCount: 0,
    totalCount: 0,
    visibleCount: 0,
    filteredTotal: 0,
    hasMore: false,
    rate: 0,
    accountLabel: '',
    hasImport: false
  },

  onLoad() {
    this._visibleLimit = PAGE_SIZE;
    this._failedIds = {};
    this._ckUsed = {};
    this.setData({
      themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default'),
      heroIconUrl: iconService.getEquipmentIcon('Magic Mirror') || ''
    });
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        this.setData({ heroIconUrl: iconService.getEquipmentIcon('Magic Mirror') || '' });
        if (this._catalogSource) this.loadCatalog();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
  },

  onShow() {
    this.loadCatalog();
  },

  onUnload() {
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  onReachBottom() {
    if (this.data.hasMore) {
      this._visibleLimit = (this._visibleLimit || PAGE_SIZE) + PAGE_SIZE;
      this._applyFilters();
    }
  },

  loadCatalog() {
    let raw = null;
    let label = '';
    let isCn = false;

    try {
      const player = wx.getStorageSync(DEFAULT_PLAYER) || {};
      const tag = villageJsonAdapter.normalizeTag(player.playerTag || player.tag);
      isCn = !!(player.isCn || player.region === 'cn' || (tag && cnStore.isCnAccount(tag)));
      label = tag ? ((isCn ? '国服' : '国际服') + ' · ' + (player.playerName || player.name || tag)) : '';
      if (isCn && tag) {
        raw = cnStore.getRawJson(tag);
      }
      if (!raw && tag) {
        raw = wx.getStorageSync(tagStorage(tag));
      }
      if (!raw) {
        const legacy = wx.getStorageSync('coc_village_export_v1');
        if (legacy && typeof legacy === 'object') {
          const legacyTag = villageJsonAdapter.normalizeTag(legacy.tag);
          if (!tag || !legacyTag || legacyTag === tag) {
            raw = legacy;
          }
        }
      }
    } catch (e) {}

    const activeRegion = isCn ? 'cn' : 'global';
    this._accountLabel = label;
    this._hasImport = !!raw;
    this._isAccountCn = isCn;

    const source = catalog.categories.map(cat => {
      const collection = raw ? idsFrom(raw, cat) : { ids: new Set(), quantities: {} };
      const items = cat.items.map(item => {
        const exclusive = !!(CN_THRESHOLDS[cat.key] && Number(item.id) >= CN_THRESHOLDS[cat.key]);
        const tierMeta = TIER_MAP[item.tier] || null;
        const owned = collection.ids.has(item.id);
        const title = exclusive ? ('国服专属 #' + item.id.slice(-4)) : (item.cn || item.name);
        const sub = exclusive ? ('ID ' + item.id) : '';
        const ckImg = item.fb || (item.ck ? (CK_BASE + encodeURI(item.ck)) : '');
        const heroIcon = (!item.img && item.hero) ? (iconService.getHeroIcon(item.hero) || '') : '';
        return {
          id: item.id,
          title,
          sub,
          searchKey: (title + ' ' + (item.name || '') + ' ' + item.id).toLowerCase(),
          img: item.img ? (ICON_BASE + item.img) : '',
          ckImg,
          heroIcon,
          owned,
          quantity: collection.quantities[item.id] || 0,
          exclusive,
          tierLabel: tierMeta ? tierMeta.label : '',
          tierCls: tierMeta ? tierMeta.cls : ''
        };
      });

      if (activeRegion === 'cn' && raw && CN_THRESHOLDS[cat.key]) {
        const existing = new Set(items.map(item => item.id));
        collection.ids.forEach(id => {
          if (Number(id) >= CN_THRESHOLDS[cat.key] && !existing.has(id)) {
            const shortId = String(id).slice(-4);
            items.push({
              id,
              title: '国服专属 #' + shortId,
              sub: 'ID ' + id,
              searchKey: ('国服专属 ' + id).toLowerCase(),
              img: '',
              ckImg: '',
              heroIcon: '',
              owned: true,
              quantity: collection.quantities[id] || 1,
              exclusive: true,
              tierLabel: '',
              tierCls: ''
            });
          }
        });
      }
      return { key: cat.key, label: cat.label, items };
    });

    this._catalogSource = source;
    this._activeRegion = activeRegion;
    this._applyFilters();
  },

  _applyFilters() {
    const region = this._activeRegion || this.data.region;
    const categoryKey = this.data.categoryKey;
    const onlyOwned = this.data.onlyOwned;
    const ownedFirst = this.data.ownedFirst;
    const q = String(this.data.searchQuery || '').trim().toLowerCase();
    const limit = this._visibleLimit || PAGE_SIZE;

    // 1. 先按区服统计每个分类的已拥有数（用于顶部 Tab 徽标）
    const regionSource = (this._catalogSource || []).map(cat => {
      const regionItems = cat.items.filter(item => region !== 'global' || !item.exclusive);
      const ownedCnt = regionItems.reduce((acc, it) => acc + (it.owned ? 1 : 0), 0);
      return {
        key: cat.key,
        label: cat.label,
        total: regionItems.length,
        owned: ownedCnt,
        items: regionItems
      };
    });

    const allOwnedTotal = regionSource.reduce((s, c) => s + c.owned, 0);
    const categoryTabs = [
      { key: 'all', label: '全部', owned: allOwnedTotal }
    ].concat(regionSource.map(c => ({ key: c.key, label: c.label, owned: c.owned })));

    // 2. 当前选定分类的总计完成率
    const scopedCats = regionSource.filter(c => categoryKey === 'all' || c.key === categoryKey);
    let totalCount = 0;
    let ownedCount = 0;
    scopedCats.forEach(c => {
      totalCount += c.total;
      ownedCount += c.owned;
    });

    // 3. 过滤、排序并按分批上限切片（避免一次性 setData 800+ 节点导致卡顿）
    let filteredTotal = 0;
    let remaining = limit;
    const categories = [];

    scopedCats.forEach(cat => {
      let list = cat.items;
      if (onlyOwned) list = list.filter(it => it.owned);
      if (q) list = list.filter(it => it.searchKey.indexOf(q) >= 0);
      if (ownedFirst) {
        list = list.slice().sort((a, b) => (b.owned ? 1 : 0) - (a.owned ? 1 : 0));
      }
      filteredTotal += list.length;
      if (list.length === 0 || remaining <= 0) return;

      const slice = list.slice(0, remaining).map(it => {
        let img = it.img;
        if (this._failedIds[it.id]) {
          img = '';
        } else if (this._ckUsed[it.id] && it.ckImg) {
          img = it.ckImg;
        }
        return {
          id: it.id,
          title: it.title,
          sub: it.sub,
          img,
          ckImg: it.ckImg,
          heroIcon: it.heroIcon,
          owned: it.owned,
          quantity: it.quantity,
          exclusive: it.exclusive,
          tierLabel: it.tierLabel,
          tierCls: it.tierCls
        };
      });
      remaining -= slice.length;
      categories.push({
        key: cat.key,
        label: cat.label,
        totalMatch: list.length,
        ownedInCat: cat.owned,
        totalInCat: cat.total,
        items: slice
      });
    });

    const visibleCount = categories.reduce((s, c) => s + c.items.length, 0);
    const rate = totalCount ? Math.round((ownedCount * 100) / totalCount) : 0;

    this.setData({
      region,
      isAccountCn: !!this._isAccountCn,
      accountLabel: this._accountLabel || '',
      hasImport: !!this._hasImport,
      categoryTabs,
      categories,
      totalCount,
      ownedCount,
      visibleCount,
      filteredTotal,
      hasMore: visibleCount < filteredTotal,
      rate
    });
  },

  onSelectCategory(e) {
    const key = e.currentTarget.dataset.key;
    if (!key || key === this.data.categoryKey) return;
    haptics.tap();
    this._visibleLimit = PAGE_SIZE;
    this.setData({ categoryKey: key }, () => this._applyFilters());
  },

  onSearchInput(e) {
    this._visibleLimit = PAGE_SIZE;
    this.setData({ searchQuery: e.detail.value || '' }, () => this._applyFilters());
  },

  onClearSearch() {
    haptics.tap();
    this._visibleLimit = PAGE_SIZE;
    this.setData({ searchQuery: '' }, () => this._applyFilters());
  },

  onToggleOwned() {
    haptics.tap();
    this._visibleLimit = PAGE_SIZE;
    this.setData({ onlyOwned: !this.data.onlyOwned }, () => this._applyFilters());
  },

  onToggleOwnedFirst() {
    haptics.tap();
    this._visibleLimit = PAGE_SIZE;
    this.setData({ ownedFirst: !this.data.ownedFirst }, () => this._applyFilters());
  },

  onLoadMore() {
    haptics.tap();
    this._visibleLimit = (this._visibleLimit || PAGE_SIZE) + PAGE_SIZE;
    this._applyFilters();
  },

  onTapItem(e) {
    const { cidx, idx } = e.currentTarget.dataset;
    const cat = this.data.categories[Number(cidx)];
    const entry = cat && cat.items && cat.items[Number(idx)];
    if (!entry) return;
    haptics.tap();
    if (entry.img) {
      const urls = cat.items.filter(x => x.img).map(x => x.img);
      wx.previewImage({
        current: entry.img,
        urls: urls.length ? urls : [entry.img]
      });
    } else {
      const status = entry.owned ? ('已拥有' + (entry.quantity > 1 ? (' ×' + entry.quantity) : '')) : '暂未收集';
      wx.showToast({ title: entry.title + ' · ' + status, icon: 'none' });
    }
  },

  onImgError(e) {
    const { cidx, idx, id } = e.currentTarget.dataset;
    const cat = this.data.categories[Number(cidx)];
    const entry = cat && cat.items && cat.items[Number(idx)];
    if (entry && entry.ckImg && id && !this._ckUsed[id]) {
      this._ckUsed[id] = true;
      this.setData({ [`categories[${cidx}].items[${idx}].img`]: entry.ckImg });
      return;
    }
    if (id) this._failedIds[id] = true;
    this.setData({ [`categories[${cidx}].items[${idx}].img`]: '' });
  },

  onImport() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/toolbox/village-progress/index' });
  }
});
