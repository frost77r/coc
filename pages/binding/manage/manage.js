const { callApi } = require('../../../utils/api');
var bindingDomain = require('../../../utils/cache/domains/binding');
var cocDomain = require('../../../utils/cache/domains/coc');
var cnStore = require('../../../utils/cnAccountStore');
var iconService = require('../../../utils/cocIconService');
var haptics = require('../../../utils/haptics');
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
    var playersDirty = bindingDomain.peekPlayersDirty && bindingDomain.peekPlayersDirty();
    var clansDirty = bindingDomain.peekClansDirty && bindingDomain.peekClansDirty();
    if (!this._loadedOnce || playersDirty || clansDirty) {
      this.loadData({
        preferCache: !(playersDirty || clansDirty),
        forceRefresh: !!(playersDirty || clansDirty),
        backgroundRefresh: !(playersDirty || clansDirty),
        showLoading: !this._loadedOnce
      });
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
      var rawPlayers = res.data || [];
      var defaultItem = rawPlayers.find(function(p) { return p.isDefault; }) || rawPlayers[0] || null;
      var defaultTag = defaultItem ? defaultItem.playerTag : '';
      var players = rawPlayers.map(function(p) {
        var isCn = !!(p.isCn || p.region === 'cn');
        var leagueIconUrl = isCn
          ? (p.townHallLevel ? iconService.getTownHallIcon(p.townHallLevel) : '')
          : (iconService.getLeagueTierIcon(p.rawPlayerSnapshot || p) || p.leagueIconUrl || '');
        return Object.assign({}, p, {
          isCn: isCn,
          region: isCn ? 'cn' : 'global',
          regionText: isCn ? '国服' : '国际服',
          leagueIconUrl: leagueIconUrl,
          bindTypeText: isCn ? 'JSON导入' : (p.bindTypeText || (p.verified ? '已认证' : '关注')),
          bindTypeClass: isCn ? 'cn' : (p.bindType === 'bind' && p.verified ? 'bound' : 'follow'),
          isDefault: !!defaultTag && p.playerTag === defaultTag
        });
      });

      players.sort(function(a, b) {
        if (a.isDefault) return -1;
        if (b.isDefault) return 1;
        if (a.bindType === 'bind' && b.bindType !== 'bind') return -1;
        if (a.bindType !== 'bind' && b.bindType === 'bind') return 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });

      if (defaultItem) {
        wx.setStorageSync('defaultPlayer', defaultItem);
      } else {
        wx.removeStorageSync('defaultPlayer');
      }

      self.setData({ players: players, defaultPlayerTag: defaultTag });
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
      var rawClans = res.data || [];
      var defaultItem = rawClans.find(function(c) { return c.isDefault; }) || null;
      var defaultTag = defaultItem ? defaultItem.clanTag : '';
      var clans = rawClans.map(function(c) {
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
          isDefault: !!defaultTag && c.clanTag === defaultTag
        });
      });

      clans.sort(function(a, b) {
        if (a.isDefault) return -1;
        if (b.isDefault) return 1;
        if (a.type === 'manage' && b.type !== 'manage') return -1;
        if (a.type !== 'manage' && b.type === 'manage') return 1;
        return 0;
      });

      if (defaultItem) {
        wx.setStorageSync('defaultClan', defaultItem);
      } else if (rawClans.length === 0) {
        wx.removeStorageSync('defaultClan');
      }

      self.setData({ clans: clans, defaultClanTag: defaultTag });
    }).catch(function() {
      // 静默
    });
  },

  switchTab: function(e) {
    var tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
  },

  _markPlayerDataDirty: function() {
    var app = getApp();
    if (app && app.globalData) {
      app.globalData.needReloadVillage = true;
      app.globalData.needReloadWar = true;
    }
  },

  _markClanDataDirty: function() {
    var app = getApp();
    if (app && app.globalData) {
      app.globalData.needReloadClan = true;
      app.globalData.needReloadWar = true;
    }
  },

  // ===== 写操作：全部走 bindingDomain 失效 =====

  setDefaultPlayer: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var target = (this.data.players || []).find(function(p) { return p.playerTag === tag; });
    if (!target) return;
    haptics.tap();
    wx.showLoading({ title: '设置中...' });
    bindingDomain.setActiveDefaultPlayer(target)
      .then(function() {
        wx.hideLoading();
        wx.showToast({ title: '已设为默认', icon: 'success' });
        cocDomain.invalidatePlayerFull(tag);
        self._markPlayerDataDirty();
        self._loadedOnce = false;
        self.loadPlayers({ forceRefresh: !target.isCn, preferCache: !!target.isCn });
      }, function(err) {
        wx.hideLoading();
        wx.showToast({ title: (err && err.message) || '设置失败', icon: 'none' });
      });
  },

  updateCnJson: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var expectedMeta = cnStore.getAccountMeta(tag);
    var expectedName = (expectedMeta && expectedMeta.playerName) || tag;
    haptics.tap();
    wx.showActionSheet({
      itemList: ['从剪贴板读取并校验', '前往手动粘贴 JSON'],
      success: function(sheet) {
        if (sheet.tapIndex === 1) {
          wx.navigateTo({ url: '/pages/binding/add/index?type=player&server=cn' });
          return;
        }
        self._previewAndUpdateCnFromClipboard(tag, expectedName);
      }
    });
  },

  _previewAndUpdateCnFromClipboard: function(expectedTag, expectedName) {
    var self = this;
    var adapter = require('../../../utils/villageJsonAdapter');
    wx.getClipboardData({
      success: function(res) {
        var text = String((res && res.data) || '').trim();
        if (!text) {
          wx.showModal({
            title: '剪贴板为空',
            content: '请先在游戏内「设置 → 更多设置 → 导出数据 → 复制」，再回来点更新，或选择手动粘贴。',
            confirmText: '手动粘贴',
            success: function(r) {
              if (r.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=player&server=cn' });
            }
          });
          return;
        }
        var preview;
        var parsedTag = '';
        try {
          var rawObj = adapter.parseRawVillageJson(text);
          preview = adapter.adaptVillageJsonToPlayer(rawObj, { customName: expectedName });
          parsedTag = rawObj.tag ? adapter.normalizeTag(rawObj.tag) : '';
        } catch (err) {
          wx.showModal({
            title: '未检测到有效 JSON',
            content: (err && err.message) || '剪贴板内容不是部落冲突导出 JSON，请重新复制或前往手动粘贴。',
            confirmText: '手动粘贴',
            success: function(r) {
              if (r.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=player&server=cn' });
            }
          });
          return;
        }

        var normExpected = adapter.normalizeTag(expectedTag);
        if (parsedTag && normExpected && parsedTag !== normExpected) {
          wx.showModal({
            title: '剪贴板账号不一致',
            content: '当前账号：' + expectedName + ' (' + normExpected + ')\n剪贴板中：' + parsedTag + '（TH' + preview.townHallLevel + '）\n\n为防止误覆盖或误建账号，已拦截本次更新。请重新复制当前账号的 JSON，或前往导入页手动处理。',
            confirmText: '去导入页',
            cancelText: '取消',
            success: function(r) {
              if (r.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=player&server=cn' });
            }
          });
          return;
        }

        var cnMeta = preview.cnMeta || {};
        var detail = '标签：' + (normExpected || parsedTag)
          + '\n大本：TH' + preview.townHallLevel
          + (preview.builderHallLevel ? ('  夜世界：BH' + preview.builderHallLevel) : '')
          + '\n英雄总级：' + (cnMeta.heroTotalLevel || 0)
          + (cnMeta.activeUpgradeCount > 0 ? ('  升级中：' + cnMeta.activeUpgradeCount + ' 项') : '');
        wx.showModal({
          title: '确认更新「' + expectedName + '」？',
          content: detail + '\n\n确认后将覆盖更新该账号本地数据。',
          confirmText: '确认更新',
          success: function(confirmRes) {
            if (!confirmRes.confirm) return;
            try {
              var saved = cnStore.upsertFromJson(text, { playerTag: normExpected || parsedTag });
              bindingDomain.invalidatePlayers();
              self._markPlayerDataDirty();
              if (self.data.defaultPlayerTag === saved.account.playerTag) {
                wx.setStorageSync('defaultPlayer', saved.account);
              }
              haptics.success();
              wx.showToast({ title: '已更新国服数据', icon: 'success' });
              self.loadPlayers({ preferCache: true });
            } catch (e) {
              wx.showToast({ title: (e && e.message) || '更新失败', icon: 'none' });
            }
          }
        });
      },
      fail: function() {
        wx.navigateTo({ url: '/pages/binding/add/index?type=player&server=cn' });
      }
    });
  },

  renameCnPlayer: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var currentName = e.currentTarget.dataset.name || '';
    wx.showModal({
      title: '修改国服账号昵称',
      editable: true,
      placeholderText: '输入新昵称（最多24字）',
      content: currentName,
      success: function(res) {
        if (!res.confirm) return;
        var nextName = (res.content || '').trim();
        if (!nextName) {
          wx.showToast({ title: '昵称不能为空', icon: 'none' });
          return;
        }
        var updated = cnStore.renameAccount(tag, nextName);
        if (updated) {
          bindingDomain.invalidatePlayers();
          self._markPlayerDataDirty();
          if (self.data.defaultPlayerTag === tag) {
            wx.setStorageSync('defaultPlayer', Object.assign({}, updated, { isDefault: true }));
          }
          wx.showToast({ title: '已改名', icon: 'success' });
          self.loadPlayers({ preferCache: true });
        }
      }
    });
  },

  refreshPlayer: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '刷新中...' });
    callApi('accountService', { action: 'syncPlayer', playerTag: tag })
      .then(function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          bindingDomain.invalidatePlayers();
          cocDomain.invalidatePlayerFull(tag);
          self._markPlayerDataDirty();
          self._loadedOnce = false;
          self.loadPlayers({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '刷新失败', icon: 'none' });
        }
      }, function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); });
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
    if (cnStore.isCnAccount(tag)) {
      cnStore.removeAccount(tag);
      bindingDomain.invalidatePlayers();
      self._markPlayerDataDirty();
      wx.showToast({ title: '已删除国服账号', icon: 'success' });
      self.loadPlayers({ preferCache: true });
      return;
    }
    wx.showLoading({ title: '删除中...' });
    callApi('accountService', { action: 'removePlayer', playerTag: tag })
      .then(function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '删除成功', icon: 'success' });
          bindingDomain.invalidatePlayers();
          cocDomain.invalidatePlayerFull(tag);
          self._markPlayerDataDirty();
          self._loadedOnce = false;
          self.loadPlayers({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '删除失败', icon: 'none' });
        }
      }, function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); });
  },

  setDefaultClan: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '设置中...' });
    callApi('clanService', { action: 'setDefaultClan', clanTag: tag })
      .then(function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已设为默认', icon: 'success' });
          bindingDomain.invalidateClans();
          self._markClanDataDirty();
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '设置失败', icon: 'none' });
        }
      }, function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); });
  },

  refreshClan: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    wx.showLoading({ title: '刷新中...' });
    callApi('clanService', { action: 'syncClan', clanTag: tag })
      .then(function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '刷新成功', icon: 'success' });
          bindingDomain.invalidateClans();
          cocDomain.invalidateClanFull(tag);
          self._markClanDataDirty();
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '刷新失败', icon: 'none' });
        }
      }, function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); });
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
    callApi('clanService', { action: 'removeClan', clanTag: tag })
      .then(function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '已移除', icon: 'success' });
          bindingDomain.invalidateClans();
          cocDomain.invalidateClanFull(tag);
          self._markClanDataDirty();
          self._loadedOnce = false;
          self.loadClans({ forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '操作失败', icon: 'none' });
        }
      }, function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); });
  },

  goPlayerDetail: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (!tag) return;
    if (cnStore.isCnAccount(tag)) {
      wx.navigateTo({ url: '/pages/homeworld/index/index?playerTag=' + encodeURIComponent(tag) });
      return;
    }
    wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(tag) });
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
