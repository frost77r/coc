// pages/league/manage/signups.js
// 报名名单 - 按联赛种类分类

var leagueDomain = require('../../../utils/cache/domains/league');
var bindingDomain = require('../../../utils/cache/domains/binding');

Page({
  data: {
    eventId: '', event: null, signups: [], loading: false,
    leagueGroups: [], isLeader: false,
    assignTarget: null, assignClanOptions: [], showAssignPanel: false
  },

  _loadedOnce: false,

  onLoad(options) {
    if (options && options.id) {
      this.setData({ eventId: options.id });
      this.loadData(options.id, { preferCache: true, backgroundRefresh: true });
    } else {
      this.loadCurrentEvent();
    }
  },

  onShow() {
    if (this.data.eventId && this._loadedOnce) {
      this.loadData(this.data.eventId, { preferCache: true, backgroundRefresh: true });
    }
  },

  onPullDownRefresh() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId, { forceRefresh: true, preferCache: false });
    }
    setTimeout(function() { wx.stopPullDownRefresh(); }, 1000);
  },

  loadCurrentEvent: function() {
    var self = this;
    this.setData({ loading: true });
    leagueDomain.getOpenEvent(null, { preferCache: true })
      .then(function(res) {
        if (res.data && res.data.event) {
          var event = res.data.event;
          self.setData({ eventId: event._id, event: event });
          self.loadData(event._id, { preferCache: true, backgroundRefresh: true });
        } else {
          self.setData({ loading: false });
        }
      })
      .catch(function() { self.setData({ loading: false }); });
  },

  loadData: function(eventId, options) {
    var self = this;
    var opts = options || {};
    if (!this._loadedOnce) this.setData({ loading: true });

    var loaded = 0;
    var checkDone = function() {
      loaded++;
      if (loaded >= 2) {
        self.setData({ loading: false });
        self._loadedOnce = true;
      }
    };

    leagueDomain.getEvent(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh })
      .then(function(res) { self.setData({ event: res.data }); })
      .catch(function() {})
      .then(checkDone);

    leagueDomain.getSignups(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh })
      .then(function(res) {
        var signups = (res.data || []).map(function(s) { return self.normalizeSignup(s); });
        self.setData({ signups: signups });
        self.groupByLeague();
        self.checkPermission();
      })
      .catch(function() {})
      .then(checkDone);
  },

  normalizeSignup: function(s) {
    var heroesForWar = s.heroesForWar || [];
    var availableHeroTotalLevel = s.availableHeroTotalLevel
      || heroesForWar.filter(function(h) { return h.available !== false; }).reduce(function(sum, h) { return sum + (h.level || 0); }, 0);

    return Object.assign({}, s, {
      availableHeroTotalLevel: availableHeroTotalLevel,
      darkElixirMatchValue: s.darkElixirMatchValue !== null && s.darkElixirMatchValue !== undefined ? s.darkElixirMatchValue : null,
      preferredClanName: s.preferredClanName || '听安排',
      currentClanName: s.currentClanName || '',
      assignedClanName: s.assignedClanName || '',
      assignedGroup: s.assignedGroup || '',
      leaguePreferenceText: s.leaguePreferenceText || s.preferredClanName || '听安排'
    });
  },

  checkPermission: function() {
    var self = this;
    bindingDomain.getPlayers({ preferCache: true })
      .then(function(res) {
        var players = res.data || [];
        if (players.length > 0) {
          var player = players[0];
          if (player.clanTag && player.role) {
            var role = player.role.toLowerCase();
            self.setData({ isLeader: role === 'leader' || role === 'coleader' || role === 'admin' });
          }
        }
      })
      .catch(function() {});
  },

  groupByLeague: function() {
    var signups = this.data.signups;
    var groups = {};
    signups.forEach(function(s) {
      var key = s.leaguePreferenceText || s.preferredClanName || '听安排';
      if (!groups[key]) groups[key] = { label: key, items: [] };
      groups[key].items.push(s);
    });
    var sorted = Object.values(groups).sort(function(a, b) { return b.items.length - a.items.length; });
    this.setData({ leagueGroups: sorted });
  },

  openAssign: function(e) {
    if (!this.data.isLeader) { wx.showToast({ title: '仅首领/副手可操作', icon: 'none' }); return; }
    var signup = e.currentTarget.dataset.item;
    this.setData({ assignTarget: signup, showAssignPanel: true, assignClanOptions: this.getClanOptions() });
  },

  getClanOptions: function() {
    var event = this.data.event;
    if (event && event.clans && event.clans.length > 0) {
      return event.clans.map(function(c) {
        return { tag: c.clanTag, name: c.clanName || c.clanTag, league: c.warLeagueNameText || '' };
      });
    }
    return [];
  },

  closeAssignPanel: function() { this.setData({ showAssignPanel: false, assignTarget: null }); },

  selectClan: function(e) {
    var self = this;
    var tag = e.currentTarget.dataset.tag;
    var name = e.currentTarget.dataset.name;
    var assignTarget = this.data.assignTarget;

    wx.showModal({
      title: '确认分配',
      content: '将 ' + assignTarget.playerName + ' 分配到 ' + name + '？',
      success: function(res) { if (res.confirm) self.doAssign(assignTarget._id, tag, name); }
    });
  },

  doAssign: function(signupId, clanTag, clanName) {
    var self = this;
    wx.showLoading({ title: '分配中...' });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'assignClan', signupId: signupId, assignedClanTag: clanTag, assignedClanName: clanName },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '分配成功', icon: 'success' });
          self.closeAssignPanel();
          leagueDomain.invalidateAssignmentChanged(self.data.eventId);
          self._loadedOnce = false;
          self.loadData(self.data.eventId, { forceRefresh: true, preferCache: false });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '分配失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  exportExcel: function() {
    if (!this.data.isLeader) { wx.showToast({ title: '仅首领/副手可操作', icon: 'none' }); return; }
    var signups = this.data.signups;
    if (!signups.length) { wx.showToast({ title: '暂无报名数据', icon: 'none' }); return; }

    var headers = ['玩家名称', '标签', '大本等级', '可出战王总级', '黑油匹配值', '报名联赛', '当前部落', '分配部落', '备注'];
    var rows = signups.map(function(s) {
      return [s.playerName || '', s.playerTag || '', s.townHallLevel || '', s.availableHeroTotalLevel || 0,
        s.darkElixirMatchValue !== null ? s.darkElixirMatchValue : '',
        s.leaguePreferenceText || s.preferredClanName || '', s.currentClanName || '', s.assignedClanName || '', s.note || ''];
    });

    var csvContent = [headers].concat(rows).map(function(row) {
      return row.map(function(cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');

    var BOM = '﻿';
    var fs = wx.getFileSystemManager();
    var filePath = wx.env.USER_DATA_PATH + '/报名名单_' + (this.data.event ? this.data.event.season : '导出') + '.csv';

    fs.writeFile({
      filePath: filePath, data: BOM + csvContent, encoding: 'utf8',
      success: function() {
        wx.openDocument({ filePath: filePath, fileType: 'csv', showMenu: true,
          success: function() { wx.showToast({ title: '已导出', icon: 'success' }); },
          fail: function() { wx.showToast({ title: '打开文件失败', icon: 'none' }); }
        });
      },
      fail: function() { wx.showToast({ title: '导出失败', icon: 'none' }); }
    });
  }
});
