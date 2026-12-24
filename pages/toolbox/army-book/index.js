const { parseArmyShareCode, onArmyMapUpdated } = require('../../../utils/cocArmy');
const iconService = require('../../../utils/cocIconService');
const toolboxSync = require('../../../utils/toolboxSync');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');

const ARMY_BOOK_KEY = toolboxSync.ARMY_BOOK_KEY;

const CATEGORIES = [
  { key: 'all', label: '全部' },
  { key: 'legend', label: '冲杯' },
  { key: 'war', label: '部落战' },
  { key: 'cwl', label: '联赛' },
  { key: 'fun', label: '娱乐' }
];

const EDIT_CATEGORIES = CATEGORIES.slice(1);

function extractArmyCode(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  const match = text.match(/[?&]army=([^&#\s]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch (e) {
      return match[1].trim();
    }
  }
  return text.replace(/\s+/g, '');
}

function getCategoryLabel(key) {
  const hit = EDIT_CATEGORIES.find(c => c.key === key);
  return hit ? hit.label : '冲杯';
}

function formatDateText(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return m + '-' + day + ' ' + hh + ':' + mm;
}

function summarizeParsed(parsed) {
  if (!parsed) return { valid: false, text: '未识别到有效配兵代码' };
  const heroes = (parsed.heroes || []).length;
  const troops = (parsed.troops || []).reduce((sum, x) => sum + (x.count || 0), 0);
  const spells = (parsed.spells || []).reduce((sum, x) => sum + (x.count || 0), 0);
  const cc = (parsed.clanCastleTroops || []).length + (parsed.clanCastleSpells || []).length;
  if (heroes === 0 && troops === 0 && spells === 0 && cc === 0) {
    return { valid: false, text: '未识别到兵种或英雄，请检查配兵链接/代码' };
  }
  const parts = [];
  if (heroes > 0) parts.push(heroes + ' 英雄');
  if (troops > 0) parts.push(troops + ' 单位');
  if (spells > 0) parts.push(spells + ' 法术');
  if (cc > 0) parts.push('含援兵');
  return { valid: true, text: '已识别：' + parts.join(' · ') };
}

Page({
  data: {
    themeStyle: '',
    categories: CATEGORIES,
    editCategories: EDIT_CATEGORIES,
    activeCategory: 'all',

    cloudSynced: false,
    totalCount: 0,
    visibleList: [],

    // 导入/编辑弹窗
    showModal: false,
    editingId: '',
    formTitle: '',
    formCategory: 'legend',
    formRawCode: '',
    formNote: '',
    previewText: '',
    previewValid: false
  },

  onLoad() {
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        this._reloadList();
      });
    }
    if (onArmyMapUpdated) {
      this._offArmyMap = onArmyMapUpdated(() => {
        this._reloadList();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
  },

  onUnload() {
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
    if (this._offArmyMap) {
      this._offArmyMap();
      this._offArmyMap = null;
    }
  },

  onShow() {
    this.setData({ themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default') });
    this._reloadList();
    this._syncCloud();
  },

  _syncCloud() {
    if (this._syncingCloud) return;
    this._syncingCloud = true;
    toolboxSync.syncArmies(this._readStorage()).then((res) => {
      this._syncingCloud = false;
      if (res && res.synced) {
        this.setData({ cloudSynced: true });
        this._reloadList();
      }
    }).catch(() => {
      this._syncingCloud = false;
    });
  },

  _readStorage() {
    try {
      const list = wx.getStorageSync(ARMY_BOOK_KEY);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  },

  _writeStorage(list) {
    try {
      wx.setStorageSync(ARMY_BOOK_KEY, list);
    } catch (e) {
      wx.showToast({ title: '本地存储写入失败', icon: 'none' });
    }
  },

  _reloadList() {
    const rawList = this._readStorage();
    this._allArmies = rawList;
    const cat = this.data.activeCategory;
    const filtered = rawList.filter(item => cat === 'all' || (item.category || 'legend') === cat);
    const enriched = filtered.map(item => {
      const parsed = parseArmyShareCode(item.code || '');
      return {
        id: item.id,
        title: item.title || '未命名配兵',
        category: item.category || 'legend',
        categoryLabel: getCategoryLabel(item.category || 'legend'),
        code: item.code || '',
        note: item.note || '',
        sourceText: item.sourceText || '',
        timeText: formatDateText(item.createdAt),
        army: parsed || { heroes: [], troops: [], spells: [], clanCastleTroops: [], clanCastleSpells: [] }
      };
    });
    this.setData({
      totalCount: rawList.length,
      visibleList: enriched
    });
  },

  onSelectCategory(e) {
    const cat = e.currentTarget.dataset.cat;
    if (!cat || cat === this.data.activeCategory) return;
    haptics.tap();
    this.setData({ activeCategory: cat }, () => this._reloadList());
  },

  onOpenCreate() {
    this.setData({
      showModal: true,
      editingId: '',
      formTitle: '',
      formCategory: this.data.activeCategory === 'all' ? 'legend' : this.data.activeCategory,
      formRawCode: '',
      formNote: '',
      previewText: '支持直接粘贴游戏分享链接或纯配兵代码',
      previewValid: false
    });
  },

  onEditItem(e) {
    const id = e.currentTarget.dataset.id;
    const target = (this._allArmies || []).find(item => item.id === id);
    if (!target) return;
    const parsed = parseArmyShareCode(target.code || '');
    const summary = summarizeParsed(parsed);
    this.setData({
      showModal: true,
      editingId: target.id,
      formTitle: target.title || '',
      formCategory: target.category || 'legend',
      formRawCode: target.code || '',
      formNote: target.note || '',
      previewText: summary.text,
      previewValid: summary.valid
    });
  },

  onCloseModal() {
    this.setData({ showModal: false });
  },

  noop() {},

  onTitleInput(e) {
    this.setData({ formTitle: e.detail.value });
  },

  onNoteInput(e) {
    this.setData({ formNote: e.detail.value });
  },

  onSelectFormCategory(e) {
    const cat = e.currentTarget.dataset.cat;
    if (cat) this.setData({ formCategory: cat });
  },

  onCodeInput(e) {
    const val = e.detail.value;
    this._updateCodePreview(val);
  },

  _updateCodePreview(rawVal) {
    const code = extractArmyCode(rawVal);
    if (!code) {
      this.setData({
        formRawCode: rawVal,
        previewText: '支持直接粘贴游戏分享链接或纯配兵代码',
        previewValid: false
      });
      return;
    }
    const parsed = parseArmyShareCode(code);
    const summary = summarizeParsed(parsed);
    this.setData({
      formRawCode: rawVal,
      previewText: summary.text,
      previewValid: summary.valid
    });
  },

  onPasteClipboard() {
    wx.getClipboardData({
      success: (res) => {
        const text = (res && res.data) || '';
        if (!text.trim()) {
          wx.showToast({ title: '剪贴板为空', icon: 'none' });
          return;
        }
        this._updateCodePreview(text);
        wx.showToast({ title: '已读取剪贴板', icon: 'none' });
      },
      fail: () => {
        wx.showToast({ title: '读取剪贴板失败', icon: 'none' });
      }
    });
  },

  onSaveForm() {
    const code = extractArmyCode(this.data.formRawCode);
    if (!code) {
      wx.showToast({ title: '请先粘贴配兵链接或代码', icon: 'none' });
      return;
    }
    const parsed = parseArmyShareCode(code);
    const summary = summarizeParsed(parsed);
    if (!summary.valid) {
      wx.showToast({ title: '无法解析该配兵代码', icon: 'none' });
      return;
    }

    const list = this._readStorage();
    const editingId = this.data.editingId;
    const title = String(this.data.formTitle || '').trim() || ('我的配兵 #' + (list.length + 1));
    const category = this.data.formCategory || 'legend';
    const note = String(this.data.formNote || '').trim();

    if (editingId) {
      const idx = list.findIndex(item => item.id === editingId);
      let updatedItem = null;
      if (idx !== -1) {
        updatedItem = {
          ...list[idx],
          title,
          category,
          code,
          note
        };
        list[idx] = updatedItem;
      }
      this._writeStorage(list);
      this.setData({ showModal: false }, () => this._reloadList());
      if (updatedItem) toolboxSync.pushSaveArmy(updatedItem);
      wx.showToast({ title: '已更新配兵', icon: 'success' });
      return;
    }

    const dup = list.find(item => item.code === code);
    if (dup) {
      wx.showToast({ title: '该配兵已在收藏库中', icon: 'none' });
      return;
    }

    const createdItem = {
      id: 'army_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      title,
      category,
      code,
      note,
      sourceText: '手动导入',
      createdAt: Date.now()
    };
    list.unshift(createdItem);
    this._writeStorage(list);
    this.setData({ showModal: false }, () => this._reloadList());
    toolboxSync.pushSaveArmy(createdItem);
    wx.showToast({ title: '已收藏配兵', icon: 'success' });
  },

  onCopyLink(e) {
    const code = e.currentTarget.dataset.code;
    if (!code) return;
    const link = 'https://link.clashofclans.com/cn?action=CopyArmy&army=' + code;
    wx.setClipboardData({
      data: link,
      success: () => {
        haptics.success();
        wx.showToast({ title: '配兵直达链接已复制', icon: 'success' });
      }
    });
  },

  onDeleteItem(e) {
    const id = e.currentTarget.dataset.id;
    const title = e.currentTarget.dataset.title || '该配兵';
    wx.showModal({
      title: '删除配兵',
      content: '确认删除「' + title + '」吗？',
      confirmColor: '#DC2626',
      success: (res) => {
        if (!res.confirm) return;
        const current = this._readStorage();
        const target = current.find(item => item.id === id);
        const next = current.filter(item => item.id !== id);
        this._writeStorage(next);
        this._reloadList();
        toolboxSync.pushDeleteArmy(id, target && target.code);
        wx.showToast({ title: '已删除', icon: 'none' });
      }
    });
  }
});
