// pages/league/roster/roster.js
// 联赛名单 - 按最终分配部落 assignedClan 分组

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
    isAssigned: !!assignedKey,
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

function sortSignupItems(items) {
  return items.sort(function(a, b) {
    return (b.townHallLevel || 0) - (a.townHallLevel || 0)
      || (b.darkElixirMatchValue || 0) - (a.darkElixirMatchValue || 0)
      || (b.availableHeroTotalLevel || 0) - (a.availableHeroTotalLevel || 0);
  });
}

Page({
  data: {
    loading: true,
    error: '',
    event: null,
    eventId: '',

    groupId: '',
    groupSelectVisible: false,
    availableGroups: [],

    signups: [],
    assignmentGroups: [],
    unassignedSignups: [],

    isLeader: false,
    collapsedGroups: {},

    stats: null
  },

  _loadedOnce: false,

  onLoad(options) {
    const eventId = options && (options.eventId || options.id);
    const groupId = options && options.groupId;

    if (groupId) {
      wx.setStorageSync('currentGroupId', groupId);
    }

    if (eventId) {
      this.setData({
        eventId: eventId,
        groupId: groupId || this.data.groupId || wx.getStorageSync('currentGroupId') || ''
      }, () => {
        this.loadData(eventId, { preferCache: true, backgroundRefresh: true });
      });
      return;
    }

    if (groupId) {
      this.setData({ groupId }, () => this.loadCurrentEvent());
      return;
    }

    this.resolveCurrentGroup();
  },

  onShow() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId, { preferCache: !this._loadedOnce, forceRefresh: false });
    }
  },

  resolveCurrentGroup() {
    this.setData({ loading: !this._loadedOnce, error: '' });
    const cachedGroupId = wx.getStorageSync('currentGroupId');
    if (cachedGroupId) {
      this.setData({ groupId: cachedGroupId }, () => this.loadCurrentEvent());
      return;
    }
    this.loadMyGroupsForSelect();
  },

  loadMyGroupsForSelect() {
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok) { this.setData({ error: '读取部落组失败', loading: false }); return; }
        const groups = result.groups || [];
        if (groups.length === 0) { this.setData({ error: '请先加入部落组', loading: false }); return; }
        if (groups.length === 1) {
          const gid = groups[0].groupId || groups[0]._id;
          wx.setStorageSync('currentGroupId', gid);
          this.setData({ groupId: gid, groupSelectVisible: false }, () => this.loadCurrentEvent());
          return;
        }
        this.setData({ loading: false, availableGroups: groups, groupSelectVisible: true });
      },
      fail: () => { this.setData({ error: '读取部落组失败', loading: false }); }
    });
  },

  selectAvailableGroup(e) {
    const groupId = e.currentTarget.dataset.id;
    if (!groupId) return;
    wx.setStorageSync('currentGroupId', groupId);
    this.setData({ groupId, groupSelectVisible: false }, () => this.loadCurrentEvent());
  },

  loadCurrentEvent() {
    const groupId = this.data.groupId;
    if (!groupId) { this.setData({ error: '请选择部落组', loading: false }); return; }
    this.setData({ loading: !this._loadedOnce, error: '' });

    leagueDomain.getOpenEvent(groupId, { preferCache: !this._loadedOnce, forceRefresh: false })
      .then((res) => {
        const data = res.data;
        if (data && data.ok && data.event) {
          const event = data.event;
          this.setData({ eventId: event._id, event });
          this.loadData(event._id, { preferCache: !this._loadedOnce, forceRefresh: false });
        } else {
          this.setData({ error: '当前没有开启的联赛', loading: false });
        }
      })
      .catch(() => { this.setData({ error: '网络请求失败', loading: false }); });
  },

  loadData(eventId, options) {
    const opts = options || {};
    const self = this;

    const pEvent = leagueDomain.getEvent(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh });
    const pRoster = leagueDomain.getRoster(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh });
    const pPlayers = bindingDomain.getPlayers({ preferCache: true });

    return Promise.all([pEvent, pRoster, pPlayers]).then(function(results) {
      var eventRes = results[0];
      var rosterRes = results[1];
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

      var signups = (rosterRes && rosterRes.data || []).map(function(s) {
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
        self.buildAssignmentGroups();
        self.calcStats();
        self._loadedOnce = true;
      });
    }).catch(function(err) {
      self.setData({ loading: false });
      throw err;
    });
  },

  // 按最终分配部落分组
  buildAssignmentGroups() {
    const signups = this.data.signups;
    const event = this.data.event;
    const clans = (event && event.clans) || [];

    // 为每个 clan 建立分组
    const groups = {};
    clans.forEach(c => {
      groups[c.clanTag] = {
        clanTag: c.clanTag,
        clanName: c.clanName || c.clanTag,
        badgeUrl: c.badgeUrl || '',
        warLeagueNameText: c.warLeagueNameText || formatWarLeagueName(c.warLeagueName || ''),
        clanLevel: c.clanLevel || 0,
        capacity: 15,
        assignedCount: 0,
        requestedCount: 0,
        adjustedCount: 0,
        items: []
      };
    });

    // 建立 eventClanTags 索引
    const eventClanTags = {};
    clans.forEach(c => { eventClanTags[normalizeTag(c.clanTag)] = c; });

    // 未分配池：只有异常数据
    const unassigned = [];

    signups.forEach(s => {
      const assignedKey = normalizeTag(s.assignedClanTag);
      const signupKey = normalizeTag(s.signupClanTag);

      // 按 assignedClanTag 放入分配组
      if (assignedKey && eventClanTags[assignedKey]) {
        const groupTag = eventClanTags[assignedKey].clanTag;
        groups[groupTag].items.push(s);
        groups[groupTag].assignedCount++;
        if (s.isAdjusted) groups[groupTag].adjustedCount++;
      } else {
        // 异常：没有 assignedClanTag 或不在 event.clans 中
        unassigned.push(s);
      }

      // 统计 requestedCount（报名该部落的人数）
      if (signupKey && eventClanTags[signupKey]) {
        const signupGroupTag = eventClanTags[signupKey].clanTag;
        groups[signupGroupTag].requestedCount++;
      }
    });

    // 组内排序
    Object.values(groups).forEach(g => { sortSignupItems(g.items); });
    sortSignupItems(unassigned);

    this.setData({
      assignmentGroups: Object.values(groups),
      unassignedSignups: unassigned
    });
  },

  calcStats() {
    const signups = this.data.signups;
    const adjusted = signups.filter(s => s.isAdjusted).length;
    const abnormalUnassigned = signups.filter(s => s.isAbnormalUnassigned).length;
    const defaultAssigned = signups.length - adjusted - abnormalUnassigned;

    this.setData({
      stats: {
        total: signups.length,
        defaultAssigned: defaultAssigned,
        adjusted: adjusted,
        unassigned: abnormalUnassigned,
        missingMatchValue: signups.filter(s => s.isMissingMatchValue).length,
        fullGroups: this.data.assignmentGroups.filter(g => g.assignedCount >= g.capacity).length
      }
    });
  },

  toggleGroup(e) {
    var clanTag = e.currentTarget.dataset.clantag;
    var key = 'collapsedGroups.' + clanTag;
    var current = this.data.collapsedGroups[clanTag] || false;
    this.setData({ [key]: !current });
  },

  onPullDownRefresh() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId, { preferCache: false, forceRefresh: true })
        .then(() => { wx.stopPullDownRefresh(); })
        .catch(() => { wx.stopPullDownRefresh(); });
    } else {
      wx.stopPullDownRefresh();
    }
  },

  // 跳转名单分配页（防页面栈叠加）
  goSignups() {
    var pages = getCurrentPages();
    var prev = pages.length >= 2 ? pages[pages.length - 2] : null;
    if (prev && prev.route === 'pages/league/manage/signups') {
      wx.navigateBack({ delta: 1 });
      return;
    }

    var event = this.data.event || {};
    var eventId = this.data.eventId || event._id || '';
    var groupId = this.data.groupId || event.groupId || '';
    if (!eventId) {
      wx.showToast({ title: '缺少联赛 ID', icon: 'none' });
      return;
    }
    var params = ['id=' + encodeURIComponent(eventId)];
    if (groupId) params.push('groupId=' + encodeURIComponent(groupId));
    wx.redirectTo({ url: '/pages/league/manage/signups?' + params.join('&') });
  },

  // 导出
  exportExcel() {
    if (!this.data.isLeader) { wx.showToast({ title: '仅首领/副手可操作', icon: 'none' }); return; }
    const { signups } = this.data;
    if (!signups.length) { wx.showToast({ title: '暂无报名数据', icon: 'none' }); return; }

    const headers = ['玩家名称', '标签', '大本等级', '可出战王总级', '匹配值', '英雄配置', '报名部落', '当前部落', '分配部落', '备注'];
    const rows = signups.map(s => [
      s.playerName || '', s.playerTag || '', s.townHallLevel || '', s.availableHeroTotalLevel || 0,
      s.darkElixirMatchValue !== null ? s.darkElixirMatchValue : '', s.heroConfig || '',
      s.signupClanDisplayName, s.currentClanName || '', s.assignedClanDisplayName, s.note || ''
    ]);

    const csvContent = [headers, ...rows].map(row =>
      row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    ).join('\n');

    const BOM = '﻿';
    const fs = wx.getFileSystemManager();
    const filePath = `${wx.env.USER_DATA_PATH}/CWL分配名单_${this.data.event ? this.data.event.season : '导出'}.csv`;

    fs.writeFile({
      filePath, data: BOM + csvContent, encoding: 'utf8',
      success: () => {
        wx.openDocument({ filePath, fileType: 'csv', showMenu: true,
          success: () => wx.showToast({ title: '已导出', icon: 'success' }),
          fail: () => wx.showToast({ title: '打开文件失败', icon: 'none' })
        });
      },
      fail: () => wx.showToast({ title: '导出失败', icon: 'none' })
    });
  }
});
