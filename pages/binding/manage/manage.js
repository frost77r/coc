var bindingDomain = require('../../../utils/cache/domains/binding');
var cocDomain = require('../../../utils/cache/domains/coc');
var iconService = require('../../../utils/cocIconService');
var translateWarLeagueName = require('../../../utils/cocI18n').translateWarLeagueName;

Page({
  data: {
    activeTab: 'player',
    loading: true,
    players: [],
    clans: [],
    defaultPlayerTag: '',
    defaultClanTag: ''
  },

  _loadedOnce: false,
  _loadingData: false,

  onLoad(options) {
    var tab = options.tab;
    if (tab === 'player' || tab === 'clan') {
      this.setData({ activeTab: tab });
    }
  },

  onShow() {
    // onLoad 和 onShow 不重复请求
    if (!this._loadedOnce) {
      this.loadData({ preferCache: true, backgroundRefresh: true, showLoading: true });
    } else {
      // 已加载过，后台静默刷新
      this.loadData({ preferCache: true, backgroundRefresh: true, showLoading: false });
    }
  },

  onPullDownRefresh() {
    this._loadedOnce = false;
    this.loadData({ forceRefresh: true, preferCache: false, showLoading: false });
  },

  loadData: function(options) {
    if (this._loadingData) return;
    this._loadingData = true;

    var opts = options || {};
    var self = this;

    if (opts.showLoading) {
      this.setData({ loading: true });
    }

    Promise.all([
      this.loadPlayers(opts),
      this.loadClans(opts)
    ]).then(function() {
      self._loadedOnce = true;
      self._loadingData = false;
      self.setData({ loading: false });
      wx.stopPullDownRefresh();
    }).catch(function() {
      self._loadingData = false;
      if (!self._loadedOnce) {
        self.setData({ loading: false });
      }
      wx.stopPullDownRefresh();
    });
  },

  loadPlayers: function(options) {
    var self = this;
    var opts = options || {};

    return bindingDomain.getPlayers({
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      backgroundRefresh: !!opts.backgroundRefresh
    }).then(function(res) {
      var players = (res.data || []).map(function(p) {
        var leagueIconUrl = iconService.getLeagueTierIcon(p.rawPlayerSnapshot || p) || p.leagueIconUrl || '';
        return Object.assign({}, p, {
          leagueIconUrl: leagueIconUrl,
          bindTypeText: p.bindTypeText || (p.verified ? '已认证' : '关注'),
          bindTypeClass: p.bindType === 'bind' && p.verified ? 'bound' : 'follow',
          isDefault: p.playerTag === self.data.defaultPlayerTag
        });
      });

      players.sort(function(a, b) {
        if (a.isDefault) return -1;
        if (b.isDefault) return 1;
        if (a.bindType === 'bind' && b.bindType !== 'bind') return -1;
        if (a.bindType !== 'bind' && b.bindType === 'bind') return 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });

      self.setData({ players: players });
    }).catch(function() {
      // 静默
    });
  },

  loadClans: function(options) {
    var self = this;
    var opts = options || {};

    return bindingDomain.getClans({
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      backgroundRefresh: !!opts.backgroundRefresh
    }).then(function(res) {
      var clans = (res.data || []).map(function(c) {
        var warLeagueTrans = c.warLeague;
        if (warLeagueTrans && typeof warLeagueTrans === 'object' && warLeagueTrans.name) {
          warLeagueTrans = translateWarLeagueName(warLeagueTrans.name) || warLeagueTrans.name;
        } else if (warLeagueTrans && typeof warLeagueTrans === 'string') {
          warLeagueTrans = translateWarLeagueName(warLeagueTrans) || warLeagueTrans;
        }
        return Object.assign({}, c, {
          warLeague: warLeagueTrans,
          typeText: c.type === 'manage' ? '管理' : '关注',
          typeClass: c.type === 'manage' ? 'manage' : 'follow',
          isDefault: c.clanTag === self.data.defaultClanTag
        });
      });

      clans.sort(function(a, b) {
        if (a.isDefault) return -1;
        if (b.isDefault) return 1;
        if (a.type === 'manage' && b.type !== 'manage') return -1;
        if (a.type !== 'manage' && b.type === 'manage') return 1;
        return 0;
      });

      self.setData({ clans: clans, defaultClanTag: self.data.defaultClanTag || '' });
    }).catch(function() {
      // 静默
    });
  },

  switchTab: function(e) {
    var tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
  },

  // ===== 写操作：全部走 bindingDomain 失效 =====

  setDefaultPlayer: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '设置中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'setDefaultPlayer', playerTag: tag },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已设为默认', icon: 'success' });
          bindingDomain.invalidatePlayers();
          cocDomain.invalidatePlayerFull(tag);
          self._loadedOnce = false;
          self.loadPlayers({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  refreshPlayer: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '刷新中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'syncPlayer', playerTag: tag },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          bindingDomain.invalidatePlayers();
          cocDomain.invalidatePlayerFull(tag);
          self._loadedOnce = false;
          self.loadPlayers({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: '刷新失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  confirmDeletePlayer: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var name = e.currentTarget.dataset.name;
    wx.showModal({
      title: '删除账号',
      content: '确定删除 ' + (name || tag) + ' 吗？',
      confirmText: '删除',
      confirmColor: '#EF4444',
      success: function(res) { if (res.confirm) self.deletePlayer(tag); }
    });
  },

  deletePlayer: function(tag) {
    var self = this;
    wx.showLoading({ title: '删除中...' });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'removePlayer', playerTag: tag },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '删除成功', icon: 'success' });
          bindingDomain.invalidatePlayers();
          cocDomain.invalidatePlayerFull(tag);
          self._loadedOnce = false;
          self.loadPlayers({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: '删除失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  setDefaultClan: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '设置中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'setDefaultClan', clanTag: tag },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已设为默认', icon: 'success' });
          bindingDomain.invalidateClans();
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: '设置失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  refreshClan: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '刷新中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'syncClan', clanTag: tag },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          bindingDomain.invalidateClans();
          cocDomain.invalidateClanFull(tag);
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: '刷新失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  confirmDeleteClan: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var name = e.currentTarget.dataset.name;
    var type = e.currentTarget.dataset.type;
    var title = type === 'manage' ? '解除管理部落' : '取消关注部落';
    wx.showModal({
      title: title,
      content: '确定移除 ' + (name || tag) + ' 吗？',
      confirmText: '移除',
      confirmColor: '#EF4444',
      success: function(res) { if (res.confirm) self.deleteClan(tag); }
    });
  },

  deleteClan: function(tag) {
    var self = this;
    wx.showLoading({ title: '删除中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'removeClan', clanTag: tag },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已移除', icon: 'success' });
          bindingDomain.invalidateClans();
          cocDomain.invalidateClanFull(tag);
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: '操作失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  goPlayerDetail: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(tag) });
  },

  goClanDetail: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) wx.navigateTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(tag) });
  },

  copyTag: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({ data: tag, success: function() { wx.showToast({ title: '标签已复制', icon: 'success' }); } });
    }
  },

  goAddPlayer: function() { wx.navigateTo({ url: '/pages/binding/add/index?type=player' }); },
  goAddClan: function() { wx.navigateTo({ url: '/pages/binding/add/index?type=clan' }); },

  onShareAppMessage: function() {
    return { title: 'COC万能助手 - 我的绑定', path: '/pages/me/index/index' };
  }
});
