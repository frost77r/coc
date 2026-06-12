// pages/league/manage/signups.js
// 报名名单 - 按报名部落 signupClan 分组

var leagueDomain = require('../../../utils/cache/domains/league');
var bindingDomain = require('../../../utils/cache/domains/binding');
var iconService = require('../../../utils/cocIconService');

function normalizeSignup(s) {
  var heroesForWar = s.heroesForWar || [];
  var availableHeroTotalLevel = s.availableHeroTotalLevel
    || heroesForWar.filter(function(h) { return h.available !== false; }).reduce(function(sum, h) { return sum + (h.level || 0); }, 0);

  var signupClanTag = s.signupClanTag || s.preferredClanTag || '';
  var signupClanName = s.signupClanName || s.preferredClanName || '未指定部落';

  // 如果 assignedClanTag 为空但 signupClanTag 有值，则默认分配到报名部落
  var assignedClanTag = s.assignedClanTag || signupClanTag || '';
  var assignedClanName = s.assignedClanName || signupClanName || '';

  var isAssigned = !!(assignedClanTag || assignedClanName);
  var signupKey = normalizeTag(signupClanTag);
  var assignedKey = normalizeTag(assignedClanTag);
  var isAdjusted = !!(signupKey && assignedKey && signupKey !== assignedKey);
  var isAbnormalUnassigned = !signupKey && !assignedKey;

  return Object.assign({}, s, {
    availableHeroTotalLevel: availableHeroTotalLevel,
    darkElixirMatchValue: s.darkElixirMatchValue !== null && s.darkElixirMatchValue !== undefined ? s.darkElixirMatchValue : null,

    signupClanTag: signupClanTag,
    signupClanName: signupClanName,
    signupClanDisplayName: signupClanName || signupClanTag || '未指定部落',

    assignedClanTag: assignedClanTag,
    assignedClanName: assignedClanName,
    assignedClanDisplayName: assignedClanName || '未分配',

    currentClanName: s.currentClanName || '',
    heroConfig: s.heroConfig || '',
    note: s.note || '',

    isAssigned: isAssigned,
    isAdjusted: isAdjusted,
    isAbnormalUnassigned: isAbnormalUnassigned,
    assignedSource: s.assignedSource || (isAdjusted ? 'admin' : 'signup'),
    isMissingMatchValue: s.darkElixirMatchValue === null || s.darkElixirMatchValue === undefined || s.darkElixirMatchValue === ''
  });
}

function normalizeTag(tag) {
  return (tag || '').trim().toUpperCase();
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
    filteredSignupClanGroups: [],
    stats: null,
    activeFilter: 'all',
    activeClanTag: '',
    isLeader: false,
    loading: false,
    collapsedGroups: {},

    assignTarget: null,
    assignClanOptions: [],
    showAssignPanel: false,
    adjusting: false
  },

  _loadedOnce: false,

  onLoad(options) {
    var eventId = options && (options.id || options.eventId);
    var groupId = options && options.groupId;

    if (groupId) {
      wx.setStorageSync('currentGroupId', groupId);
      this.setData({ groupId: groupId });
    }

    if (eventId) {
      this.setData({
        eventId: eventId,
        groupId: groupId || this.data.groupId || wx.getStorageSync('currentGroupId') || ''
      });
      this.loadData(eventId, { preferCache: true, backgroundRefresh: true });
      return;
    }

    if (groupId) {
      this.loadCurrentEvent(groupId);
      return;
    }

    this.resolveCurrentGroup();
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

  resolveCurrentGroup() {
    this.setData({ loading: true, error: '' });
    var self = this;
    var cachedGroupId = wx.getStorageSync('currentGroupId');
    if (cachedGroupId) {
      this.loadCurrentEvent(cachedGroupId);
      return;
    }
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: function(res) {
        var result = res.result || {};
        if (!result.ok) { self.setData({ loading: false }); return; }
        var groups = result.groups || [];
        if (groups.length === 0) { self.setData({ loading: false }); return; }
        if (groups.length === 1) {
          var gid = groups[0].groupId || groups[0]._id;
          wx.setStorageSync('currentGroupId', gid);
          self.loadCurrentEvent(gid);
          return;
        }
        self.setData({ loading: false, availableGroups: groups, groupSelectVisible: true });
      },
      fail: function() { self.setData({ loading: false }); }
    });
  },

  loadCurrentEvent(groupId) {
    var self = this;
    this.setData({ loading: true });

    leagueDomain.getOpenEvent(groupId, { preferCache: true })
      .then(function(res) {
        if (res.data && res.data.event) {
          var event = res.data.event;
          self.setData({ eventId: event._id });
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

    var pEvent = leagueDomain.getEvent(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh });
    var pSignups = leagueDomain.getSignups(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh });
    var pPlayers = bindingDomain.getPlayers({ preferCache: true });

    return Promise.all([pEvent, pSignups, pPlayers]).then(function(results) {
      var eventRes = results[0];
      var signupRes = results[1];
      var playerRes = results[2];

      var event = eventRes && eventRes.data ? eventRes.data : null;

      // 建立玩家等级索引
      var playerMap = {};
      (playerRes && playerRes.data || []).forEach(function(p) {
        playerMap[p.playerTag] = {
          expLevel: p.expLevel || 0,
          levelBgIconUrl: iconService.getStaticIcon('lv-bg')
        };
      });

      var signups = (signupRes && signupRes.data || []).map(function(s) {
        var ns = normalizeSignup(s);
        var pInfo = playerMap[s.playerTag];
        if (pInfo) {
          ns.expLevel = pInfo.expLevel;
          ns.levelBgIconUrl = pInfo.levelBgIconUrl;
        }
        return ns;
      });
      var isLeader = !!(event && (event.myGroupRole === 'leader' || event.myGroupRole === 'deputy'));

      self.setData({
        event: event,
        signups: signups,
        isLeader: isLeader,
        loading: false
      }, function() {
        self.buildSignupClanGroups();
        self.calcStats();
        self._loadedOnce = true;
      });
    }).catch(function(err) {
      self.setData({ loading: false });
      throw err;
    });
  },

  // 按最终分配部落分组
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
        warLeagueNameText: c.warLeagueNameText || formatWarLeagueName(c.warLeagueName || ''),
        clanLevel: c.clanLevel || 0,
        total: 0,
        defaultAssigned: 0,
        adjusted: 0,
        unassigned: 0,
        missingMatchValue: 0,
        items: []
      };
    });

    // 未指定部落组
    var ungrouped = {
      clanTag: '',
      clanName: '异常未分配',
      badgeUrl: '',
      warLeagueNameText: '',
      clanLevel: 0,
      total: 0,
      defaultAssigned: 0,
      adjusted: 0,
      unassigned: 0,
      missingMatchValue: 0,
      items: []
    };

    // 建立 eventClanTags 索引
    var eventClanTags = {};
    clans.forEach(function(c) { eventClanTags[normalizeTag(c.clanTag)] = c; });

    // 按 assignedClanTag 分组
    signups.forEach(function(s) {
      var assignedKey = normalizeTag(s.assignedClanTag);
      var group = assignedKey && eventClanTags[assignedKey] ? groups[eventClanTags[assignedKey].clanTag] : ungrouped;
      group.items.push(s);
      group.total++;
      if (s.isAdjusted) group.adjusted++;
      else if (s.assignedClanTag) group.defaultAssigned++;
      else group.unassigned++;
      if (s.isMissingMatchValue) group.missingMatchValue++;
    });

    // 组内排序：TH降序 → 匹配值降序 → 王等级降序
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

    this.setData({ signupClanGroups: result }, function() {
      this.applySignupFilters();
    });
  },

  calcStats() {
    var signups = this.data.signups;
    var event = this.data.event;
    var playerSet = {};
    signups.forEach(function(s) { playerSet[s.playerTag] = true; });

    var adjusted = signups.filter(function(s) { return s.isAdjusted; }).length;
    var unassigned = signups.filter(function(s) { return !s.assignedClanTag; }).length;
    var defaultAssigned = signups.length - adjusted - unassigned;

    this.setData({
      stats: {
        total: signups.length,
        defaultAssigned: defaultAssigned,
        adjusted: adjusted,
        unassigned: unassigned,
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
    this.setData({ activeFilter: filter, activeClanTag: clanTag }, function() {
      this.applySignupFilters();
    });
  },

  // 展开/收起部落分组
  toggleGroup(e) {
    var clanTag = e.currentTarget.dataset.clantag;
    var key = 'collapsedGroups.' + clanTag;
    var current = this.data.collapsedGroups[clanTag] || false;
    this.setData({ [key]: !current });
  },

  applySignupFilters() {
    var groups = this.data.signupClanGroups;
    var filter = this.data.activeFilter;
    var clanTag = this.data.activeClanTag;

    if (filter === 'all') {
      this.setData({ filteredSignupClanGroups: groups });
      return;
    }

    var result = groups.map(function(g) {
      if (filter === 'clan' && g.clanTag !== clanTag) return null;

      var filtered = g.items.filter(function(s) {
        if (filter === 'unassigned') return !s.assignedClanTag;
        if (filter === 'adjusted') return s.isAdjusted;
        if (filter === 'missing') return s.isMissingMatchValue;
        return true;
      });

      if (filtered.length === 0) return null;

      return Object.assign({}, g, { items: filtered, total: filtered.length });
    }).filter(Boolean);

    this.setData({ filteredSignupClanGroups: result });
  },

  // ========== 调整分配 ==========
  openAdjustAssign(e) {
    if (!this.data.isLeader) { wx.showToast({ title: '仅首领/副手可操作', icon: 'none' }); return; }
    var signup = e.currentTarget.dataset.item;
    this.setData({
      assignTarget: signup,
      showAssignPanel: true,
      assignClanOptions: this.getClanOptions(signup)
    });
  },

  getClanOptions(signup) {
    var event = this.data.event;
    if (!event || !event.clans) return [];
    return event.clans.map(function(c) {
      var isSignupClan = signup && normalizeTag(signup.signupClanTag) === normalizeTag(c.clanTag);
      var isCurrent = signup && normalizeTag(signup.assignedClanTag) === normalizeTag(c.clanTag);
      return {
        tag: c.clanTag,
        name: c.clanName || c.clanTag,
        badgeUrl: c.badgeUrl || '',
        league: c.warLeagueNameText || formatWarLeagueName(c.warLeagueName || ''),
        isSignupClan: isSignupClan,
        isCurrent: isCurrent
      };
    });
  },

  closeAssignPanel() { this.setData({ showAssignPanel: false, assignTarget: null }); },

  selectAssignClan(e) {
    var tag = e.currentTarget.dataset.tag;
    var name = e.currentTarget.dataset.name;
    var signup = this.data.assignTarget;

    if (normalizeTag(signup.assignedClanTag) === normalizeTag(tag)) {
      wx.showToast({ title: '已经分配到该部落', icon: 'none' });
      return;
    }

    var self = this;
    wx.showModal({
      title: '确认调整',
      content: '将 ' + signup.playerName + ' 调整到 ' + name + '？',
      success: function(res) {
        if (res.confirm) self.doAssign(signup._id, tag, name);
      }
    });
  },

  doAssign(signupId, clanTag, clanName) {
    var self = this;
    wx.showLoading({ title: '调整中...' });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'assignClan', signupId: signupId, assignedClanTag: clanTag, assignedClanName: clanName },
      success: function(res) {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '调整成功', icon: 'success' });
          self.closeAssignPanel();
          leagueDomain.invalidateAssignmentChanged(self.data.eventId);
          self.loadData(self.data.eventId, { preferCache: false, forceRefresh: true });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '调整失败', icon: 'none' });
        }
      },
      fail: function() { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
    });
  },

  restoreSignupClan(e) {
    if (!this.data.isLeader) { wx.showToast({ title: '仅首领/副手可操作', icon: 'none' }); return; }
    var signup = e.currentTarget.dataset.item;
    var self = this;

    wx.showModal({
      title: '恢复报名部落',
      content: '确定要将 ' + signup.playerName + ' 恢复到报名部落 ' + signup.signupClanDisplayName + ' 吗？',
      success: function(res) {
        if (res.confirm) {
          self.doAssign(signup._id, signup.signupClanTag, signup.signupClanName);
        }
      }
    });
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

  // 复制标签
  copyTag(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: function() { wx.showToast({ title: '标签已复制', icon: 'success' }); }
      });
    }
  },

  // 跳转分配页（防页面栈叠加）
  goRoster() {
    var pages = getCurrentPages();
    var prev = pages.length >= 2 ? pages[pages.length - 2] : null;
    if (prev && prev.route === 'pages/league/roster/roster') {
      wx.navigateBack({ delta: 1 });
      return;
    }

    var event = this.data.event || {};
    var eventId = this.data.eventId || event._id || '';
    var groupId = event.groupId || this.data.groupId || '';
    if (!eventId && !groupId) {
      wx.showToast({ title: '缺少联赛信息', icon: 'none' });
      return;
    }
    var params = [];
    if (eventId) params.push('eventId=' + encodeURIComponent(eventId));
    if (groupId) params.push('groupId=' + encodeURIComponent(groupId));
    wx.navigateTo({ url: '/pages/league/roster/roster?' + params.join('&') });
  }
});
