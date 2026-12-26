'use strict';

const upgradeAlertService = require('../../../utils/upgradeAlertService');
const iconService = require('../../../utils/cocIconService');
const themeManager = require('../../../utils/themeManager');
const haptics = require('../../../utils/haptics');
const adapter = require('../../../utils/villageJsonAdapter');

Page({
  data: {
    themeStyle: '',
    heroIconUrl: '',
    activeTab: 'done', // 'done' | 'active'
    selectedTag: 'all',

    trackedAccountCount: 0,
    finishedCount: 0,
    soonCount: 0,
    activeCount: 0,

    accountFilters: [],
    visibleGroups: [],

    pushConfig: {
      configured: false,
      templateId: '',
      remainingQuota: 0,
      pushEnabled: true
    },
    subscribing: false
  },

  onLoad(options) {
    this._isPageVisible = true;
    const initTag = options && options.tag ? adapter.normalizeTag(decodeURIComponent(options.tag)) : '';
    if (initTag) this._initTag = initTag;
    this.setData({
      themeStyle: themeManager.getThemeStyle(wx.getStorageSync('appTheme') || 'default'),
      heroIconUrl: iconService.getIconByType('village', "Builder's Hut") || ''
    });
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        this.setData({ heroIconUrl: iconService.getIconByType('village', "Builder's Hut") || '' });
        this._refreshLocal();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._refreshLocal(true);
    this._loadPushConfig(false);
  },

  onShow() {
    this._isPageVisible = true;
    this._refreshLocal(false);
  },

  onHide() {
    this._isPageVisible = false;
    this._stopTicker();
  },

  onUnload() {
    this._isPageVisible = false;
    this._stopTicker();
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  onPullDownRefresh() {
    this._refreshLocal(false);
    this._loadPushConfig(true).finally(() => wx.stopPullDownRefresh());
  },

  async _loadPushConfig(force) {
    const cfg = await upgradeAlertService.fetchPushConfig(!!force);
    this.setData({ pushConfig: cfg });
  },

  _stopTicker() {
    if (this._ticker) {
      clearTimeout(this._ticker);
      this._ticker = null;
    }
  },

  _startTicker() {
    this._stopTicker();
    if (this._isPageVisible === false) return;
    const snap = this._lastSnap;
    if (!snap || !snap.accounts || !snap.accounts.length) return;
    let minRem = Infinity;
    snap.accounts.forEach(acc => {
      (acc.activeItems || []).forEach(it => {
        if (it.remSec > 0 && it.remSec < minRem) minRem = it.remSec;
      });
    });
    if (!Number.isFinite(minRem)) return;
    const nowMs = Date.now();
    const delayMs = minRem < 3600
      ? (1000 - (nowMs % 1000) + 20)
      : Math.min(30000, Math.max(1000, (minRem - 3599) * 1000));
    this._ticker = setTimeout(() => {
      this._ticker = null;
      this._refreshLocal(false);
    }, delayMs);
    if (this._ticker && typeof this._ticker.unref === 'function') {
      this._ticker.unref();
    }
  },

  _refreshLocal(isInitial) {
    const snap = upgradeAlertService.scanAllAccountAlerts();
    this._lastSnap = snap;

    let selectedTag = this.data.selectedTag;
    if (isInitial && this._initTag && snap.accounts.some(a => a.tag === this._initTag)) {
      selectedTag = this._initTag;
    } else if (selectedTag !== 'all' && !snap.accounts.some(a => a.tag === selectedTag)) {
      selectedTag = 'all';
    }

    let activeTab = this.data.activeTab;
    if (isInitial) {
      activeTab = snap.finishedCount > 0 ? 'done' : 'active';
    }

    const accountFilters = [
      { tag: 'all', name: '全部账号', count: activeTab === 'done' ? snap.finishedCount : snap.activeCount, isCn: false }
    ].concat(snap.accounts.map(a => ({
      tag: a.tag,
      name: a.name,
      isCn: a.isCn,
      count: activeTab === 'done' ? a.doneCount : a.activeCount
    })));

    const filteredAccounts = selectedTag === 'all'
      ? snap.accounts
      : snap.accounts.filter(a => a.tag === selectedTag);

    const visibleGroups = filteredAccounts
      .map(a => {
        const list = activeTab === 'done' ? a.doneItems : a.activeItems;
        return {
          tag: a.tag,
          name: a.name,
          isCn: a.isCn,
          regionLabel: a.regionLabel,
          th: a.th,
          thIconUrl: a.thIconUrl,
          syncTimeText: a.syncTimeText,
          idleHintsText: a.idleHintsText,
          doneCount: a.doneCount,
          activeCount: a.activeCount,
          items: list
        };
      })
      .filter(g => g.items.length > 0);

    this.setData({
      activeTab,
      selectedTag,
      trackedAccountCount: snap.trackedAccountCount,
      finishedCount: snap.finishedCount,
      soonCount: snap.soonCount,
      activeCount: snap.activeCount,
      accountFilters,
      visibleGroups
    });

    this._startTicker();
  },

  onSelectTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    haptics.tap();
    this.setData({ activeTab: tab }, () => this._refreshLocal(false));
  },

  onSelectAccount(e) {
    const tag = e.currentTarget.dataset.tag;
    if (!tag || tag === this.data.selectedTag) return;
    haptics.tap();
    this.setData({ selectedTag: tag }, () => this._refreshLocal(false));
  },

  onMarkHandled(e) {
    const { gidx, idx } = e.currentTarget.dataset;
    const grp = this.data.visibleGroups[Number(gidx)];
    const item = grp && grp.items && grp.items[Number(idx)];
    if (!item) return;
    haptics.tap();
    upgradeAlertService.markItemHandled(item);
    this._refreshLocal(false);
    wx.showToast({ title: '已标记处理', icon: 'none' });
  },

  onMarkAccountAllHandled(e) {
    const tag = e.currentTarget.dataset.tag;
    const snap = this._lastSnap;
    const acc = snap && snap.accounts && snap.accounts.find(a => a.tag === tag);
    if (!acc || !acc.doneItems.length) return;
    haptics.tap();
    upgradeAlertService.markAccountDoneHandled(acc);
    this._refreshLocal(false);
    wx.showToast({ title: '已全部消除', icon: 'success' });
  },

  async onAddCalendar(e) {
    const { gidx, idx } = e.currentTarget.dataset;
    const grp = this.data.visibleGroups[Number(gidx)];
    const item = grp && grp.items && grp.items[Number(idx)];
    if (!item) return;
    haptics.tap();
    try {
      const res = await upgradeAlertService.addUpgradeToCalendar(item);
      if (res && res.ok) {
        this._refreshLocal(false);
        wx.showToast({ title: '已加入手机日历提醒', icon: 'success' });
      } else if (res && res.authDenied) {
        wx.showModal({
          title: '需要日历写入权限',
          content: '你之前拒绝了写入日历权限，前往设置开启后即可到点准时响铃提醒。',
          confirmText: '去开启',
          success: (m) => {
            if (m.confirm) wx.openSetting({});
          }
        });
      }
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '添加失败', icon: 'none' });
    }
  },

  async onSubscribeWeChat() {
    if (this.data.subscribing) return;
    const cfg = this.data.pushConfig || {};
    haptics.tap();
    if (!cfg.configured || !cfg.templateId) {
      wx.showModal({
        title: '微信服务通知尚未绑定模板',
        content: '在微信公众平台「功能 → 订阅消息」选用一次性模板后，将模板 ID 配置到后端环境变量 WX_SUBSCRIBE_TEMPLATE_ID 并重启即可自动开启。\n\n当前可直接使用「日历提醒」功能，到点同样准时弹窗响铃。',
        showCancel: false,
        confirmText: '知道了'
      });
      return;
    }

    this.setData({ subscribing: true });
    try {
      const res = await upgradeAlertService.requestWeChatSubscribe(cfg.templateId);
      if (res && res.accepted) {
        wx.showToast({ title: '预约成功（剩余 ' + res.remainingQuota + ' 次）', icon: 'success' });
        this._loadPushConfig(true);
      } else if (res && res.rejected) {
        wx.showToast({ title: '你取消了微信推送授权', icon: 'none' });
      } else {
        wx.showToast({ title: '未完成订阅授权', icon: 'none' });
      }
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '订阅失败', icon: 'none' });
    } finally {
      this.setData({ subscribing: false });
    }
  },

  async onTogglePush() {
    const cfg = this.data.pushConfig || {};
    if (!cfg.configured) return;
    haptics.tap();
    const next = !cfg.pushEnabled;
    try {
      const r = await upgradeAlertService.toggleWeChatPush(next);
      if (r && r.ok) {
        this.setData({ 'pushConfig.pushEnabled': !!r.pushEnabled });
        wx.showToast({ title: r.pushEnabled ? '已开启微信推送' : '已暂停微信推送', icon: 'none' });
      }
    } catch (e) {
      wx.showToast({ title: '操作失败，请重试', icon: 'none' });
    }
  },

  onGoUpdateJson() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/toolbox/village-progress/index' });
  },

  onIconError(e) {
    const { gidx, idx } = e.currentTarget.dataset;
    this.setData({ [`visibleGroups[${gidx}].items[${idx}].iconUrl`]: '' });
  }
});
