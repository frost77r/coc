// pages/league/manage/signups.js
// 报名名单 - 按报名部落 signupClan 分组

var leagueDomain = require('../../../utils/cache/domains/league');

function normalizeSignup(s) {
  var heroesForWar = s.heroesForWar || [];
  var availableHeroTotalLevel = s.availableHeroTotalLevel
    || heroesForWar.filter(function(h) { return h.available !== false; }).reduce(function(sum, h) { return sum + (h.level || 0); }, 0);

  var signupClanTag = s.signupClanTag || s.preferredClanTag || '';
  var signupClanName = s.signupClanName || s.preferredClanName || '未指定部落';

  return Object.assign({}, s, {
    availableHeroTotalLevel: availableHeroTotalLevel,
    darkElixirMatchValue: s.darkElixirMatchValue !== null && s.darkElixirMatchValue !== undefined ? s.darkElixirMatchValue : null,

    signupClanTag: signupClanTag,
    signupClanName: signupClanName,
    signupClanDisplayName: signupClanName || signupClanTag || '未指定部落',

    assignedClanTag: s.assignedClanTag || '',
    assignedClanName: s.assignedClanName || '',
    assignedClanDisplayName: s.assignedClanName || '未分配',

    currentClanName: s.currentClanName || '',
    heroConfig: s.heroConfig || '',
    note: s.note || '',

    isAssigned: !!(s.assignedClanTag || s.assignedClanName),
    isMissingMatchValue: s.darkElixirMatchValue === null || s.darkElixirMatchValue === undefined || s.darkElixirMatchValue === ''
  });
}

function formatWarLeagueName(name) {
  var map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜III', 'Bronze League II': '青铜II', 'Bronze League I': '青铜I',
    'Silver League III': '白银III', 'Silver League II': '白银II', 'Silver League I': '白银I',
    'Gold League III': '黄金III', 'Gold League II': '黄金II', 'Gold League I': '黄金I',
    'Crystal League III': '水晶III', 'Crystal League II': '水晶II', 'Crystal League I': '水晶I',
    'Master League III': '大师III', 'Master League II': '大师II', 'Master League I': '大师I',
    'Champion League III': '冠军III', 'Champion League II': '冠军II', 'Champion League I': '冠军I',
    'Titan League III': '泰坦III', 'Titan League II': '泰坦II', 'Titan League I': '泰坦I',
    'Legend League': '传奇'
  };
  return map[name] || name || '';
}

Page({
  data: {
    eventId: '',
    event: null,
    signups: [],
    signupClanGroups: [],
    stats: null,
    activeFilter: 'all',
    activeClanTag: '',
    isLeader: false,
    loading: false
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
      this.loadData(this.data.eventId, { forceRefresh: true, preferCache: false })
        .then(function() { wx.stopPullDownRefresh(); })
        .catch(function() { wx.stopPullDownRefresh(); });
    } else {
      wx.stopPullDownRefresh();
    }
  },

  loadCurrentEvent() {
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

  loadData(eventId, options) {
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
      .then(function(res) {
        if (res.data) {
          var evt = res.data;
          self.setData({ event: evt });
          // 从 event 获取 canManage（后端返回 myGroupRole）
          if (evt.myGroupRole === 'leader' || evt.myGroupRole === 'deputy') {
            self.setData({ isLeader: true });
          }
        }
      })
      .catch(function() {})
      .then(checkDone);

    leagueDomain.getSignups(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh })
      .then(function(res) {
        var signups = (res.data || []).map(function(s) { return normalizeSignup(s); });
        self.setData({ signups: signups });
        self.buildSignupClanGroups();
        self.calcStats();
      })
      .catch(function() {})
      .then(checkDone);
  },

  // 按报名部落分组
  buildSignupClanGroups() {
    var signups = this.data.signups;
    var event = this.data.event;
    var clans = (event && event.clans) || [];
    var groups = {};

    // 先按 event.clans 建立空组
    clans.forEach(function(c) {
      groups[c.clanTag] = {
        clanTag: c.clanTag,
        clanName: c.clanName || c.clanTag,
        badgeUrl: c.badgeUrl || '',
        warLeagueNameText: formatWarLeagueName(c.warLeagueName || ''),
        clanLevel: c.clanLevel || 0,
        total: 0,
        assigned: 0,
        unassigned: 0,
        missingMatchValue: 0,
        items: []
      };
    });

    // 未指定部落组
    var ungrouped = {
      clanTag: '',
      clanName: '未指定部落',
      badgeUrl: '',
      warLeagueNameText: '',
      clanLevel: 0,
      total: 0,
      assigned: 0,
      unassigned: 0,
      missingMatchValue: 0,
      items: []
    };

    // 把 signups 放到对应组
    signups.forEach(function(s) {
      var key = s.signupClanTag;
      var group = key && groups[key] ? groups[key] : ungrouped;
      group.items.push(s);
      group.total++;
      if (s.isAssigned) group.assigned++;
      else group.unassigned++;
      if (s.isMissingMatchValue) group.missingMatchValue++;
    });

    // 组内排序：TH降序 → 匹配值降序 → 王等级降序 → 报名时间升序
    var sortFn = function(a, b) {
      return (b.townHallLevel || 0) - (a.townHallLevel || 0)
        || (b.darkElixirMatchValue || 0) - (a.darkElixirMatchValue || 0)
        || (b.availableHeroTotalLevel || 0) - (a.availableHeroTotalLevel || 0);
    };

    var result = [];
    clans.forEach(function(c) {
      var g = groups[c.clanTag];
      if (g) {
        g.items.sort(sortFn);
        result.push(g);
      }
    });

    if (ungrouped.items.length > 0) {
      ungrouped.items.sort(sortFn);
      result.push(ungrouped);
    }

    this.setData({ signupClanGroups: result });
  },

  calcStats() {
    var signups = this.data.signups;
    var event = this.data.event;
    var playerSet = {};
    signups.forEach(function(s) { playerSet[s.playerTag] = true; });

    this.setData({
      stats: {
        total: signups.length,
        assigned: signups.filter(function(s) { return s.isAssigned; }).length,
        unassigned: signups.filter(function(s) { return !s.isAssigned; }).length,
        missingMatchValue: signups.filter(function(s) { return s.isMissingMatchValue; }).length,
        clanCount: (event && event.clans) ? event.clans.length : 0,
        playerCount: Object.keys(playerSet).length
      }
    });
  },

  // 筛选
  setFilter(e) {
    var filter = e.currentTarget.dataset.filter;
    var clanTag = e.currentTarget.dataset.clantag || '';
    this.setData({ activeFilter: filter, activeClanTag: clanTag });
  },

  getFilteredGroups() {
    var groups = this.data.signupClanGroups;
    var filter = this.data.activeFilter;
    var clanTag = this.data.activeClanTag;

    if (filter === 'all') return groups;

    return groups.map(function(g) {
      if (filter === 'clan' && g.clanTag !== clanTag) return null;

      var filtered = g.items.filter(function(s) {
        if (filter === 'unassigned') return !s.isAssigned;
        if (filter === 'assigned') return s.isAssigned;
        if (filter === 'missing') return s.isMissingMatchValue;
        return true;
      });

      if (filtered.length === 0) return null;

      return Object.assign({}, g, { items: filtered, total: filtered.length });
    }).filter(Boolean);
  },

  // 导出 CSV
  exportExcel() {
    if (!this.data.isLeader) { wx.showToast({ title: '仅首领/副手可操作', icon: 'none' }); return; }
    var signups = this.data.signups;
    if (!signups.length) { wx.showToast({ title: '暂无报名数据', icon: 'none' }); return; }

    var headers = ['玩家名称', '标签', '大本等级', '可出战王总级', '匹配值', '英雄配置', '报名部落', '当前部落', '分配部落', '备注'];
    var rows = signups.map(function(s) {
      return [
        s.playerName || '', s.playerTag || '', s.townHallLevel || '', s.availableHeroTotalLevel || 0,
        s.darkElixirMatchValue !== null ? s.darkElixirMatchValue : '',
        s.heroConfig || '',
        s.signupClanDisplayName, s.currentClanName || '', s.assignedClanDisplayName, s.note || ''
      ];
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
  },

  // 跳转分配页
  goRoster() {
    wx.navigateTo({ url: '/pages/league/roster/roster?groupId=' + (this.data.event && this.data.event.groupId || '') });
  }
});
