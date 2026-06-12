// pages/league/roster/roster.js
// 分配人员 - 按联赛种类分配部落，仅首领/副手可操作

const { translateWarLeagueName } = require('../../../utils/cocI18n');
var leagueDomain = require('../../../utils/cache/domains/league');
var bindingDomain = require('../../../utils/cache/domains/binding');

Page({
  data: {
    loading: true,
    error: '',
    event: null,
    eventId: '',

    // 部落组
    groupId: '',
    groupSelectVisible: false,
    availableGroups: [],

    // 按联赛种类分组
    leagueGroups: [],

    // 权限
    isLeader: false,

    // 分配面板
    assignTarget: null,
    assignClanOptions: [],
    showAssignPanel: false,

    // 用户查看的分配结果
    myAssignment: null
  },

  _loadedOnce: false,

  onLoad(options) {
    // 优先使用 URL groupId
    if (options && options.groupId) {
      wx.setStorageSync('currentGroupId', options.groupId);
      this.setData({ groupId: options.groupId }, () => this.loadCurrentEvent());
      return;
    }
    this.resolveCurrentGroup();
  },

  onShow() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId, { preferCache: !this._loadedOnce, forceRefresh: false });
    }
  },

  // ========== 部落组自动解析 ==========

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
        if (!result.ok) {
          this.setData({ error: '读取部落组失败', loading: false });
          return;
        }

        const groups = result.groups || [];
        if (groups.length === 0) {
          this.setData({ error: '请先加入部落组', loading: false });
          return;
        }

        if (groups.length === 1) {
          const gid = groups[0].groupId || groups[0]._id;
          wx.setStorageSync('currentGroupId', gid);
          this.setData({ groupId: gid, availableGroups: groups, groupSelectVisible: false }, () => this.loadCurrentEvent());
          return;
        }

        // 多个部落组：让用户选择
        this.setData({ loading: false, availableGroups: groups, groupSelectVisible: true });
      },
      fail: () => {
        this.setData({ error: '读取部落组失败', loading: false });
      }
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
    if (!groupId) {
      this.setData({ error: '请选择部落组', loading: false });
      return;
    }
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
      .catch(() => {
        this.setData({ error: '网络请求失败', loading: false });
      });
  },

  loadData(eventId, options) {
    const opts = options || {};
    const that = this;

    const pEvent = leagueDomain.getEvent(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh })
      .then((res) => {
        if (res.data) {
          that.setData({ event: res.data });
        }
      })
      .catch(() => {});

    const pRoster = leagueDomain.getRoster(eventId, { preferCache: opts.preferCache !== false, forceRefresh: !!opts.forceRefresh })
      .then((res) => {
        if (res.data) {
          const signups = res.data.map((s) => that.normalizeSignup(s));
          that.setData({ signups });
          that.groupByLeague();
          that.checkPermission(signups);
          that.findMyAssignment(signups);
        }
      })
      .catch(() => {});

    return Promise.all([pEvent, pRoster]).then(() => {
      that._loadedOnce = true;
      that.setData({ loading: false });
    });
  },

  normalizeSignup(s) {
    const heroesForWar = s.heroesForWar || [];
    const availableHeroTotalLevel = s.availableHeroTotalLevel
      || heroesForWar.filter(h => h.available !== false).reduce((sum, h) => sum + (h.level || 0), 0);

    return {
      ...s,
      availableHeroTotalLevel,
      leaguePreferenceText: s.leaguePreferenceText || s.preferredClanName || '听安排'
    };
  },

  // 检查权限
  checkPermission(signups) {
    bindingDomain.getPlayers({ preferCache: true })
      .then((res) => {
        const players = res.data;
        if (players && players.length > 0) {
          const player = players[0];
          if (player.clanTag && player.role) {
            const role = player.role.toLowerCase();
            const isLeader = role === 'leader' || role === 'coleader' || role === 'admin';
            this.setData({ isLeader });
          }
        }
      })
      .catch(() => {});
  },

  // 找到当前用户的分配结果
  findMyAssignment(signups) {
    bindingDomain.getPlayers({ preferCache: true })
      .then((res) => {
        const players = res.data;
        if (players && players.length > 0) {
          const playerTag = players[0].playerTag;
          const mySignup = signups.find(s => s.playerTag === playerTag);
          if (mySignup && mySignup.assignedClanName) {
            this.setData({
              myAssignment: {
                clanName: mySignup.assignedClanName,
                league: mySignup.leaguePreferenceText || mySignup.preferredClanName || ''
              }
            });
          }
        }
      })
      .catch(() => {});
  },

  // 按联赛种类分组
  groupByLeague() {
    const { signups } = this.data;
    const groups = {};
    signups.forEach(s => {
      const key = s.leaguePreferenceText || s.preferredClanName || '听安排';
      if (!groups[key]) groups[key] = { label: key, items: [] };
      groups[key].items.push(s);
    });
    const sorted = Object.values(groups).sort((a, b) => b.items.length - a.items.length);
    this.setData({ leagueGroups: sorted });
  },

  // ========== 分配部落（仅首领/副手） ==========

  openAssign(e) {
    if (!this.data.isLeader) {
      wx.showToast({ title: '仅首领/副手可操作', icon: 'none' });
      return;
    }
    const signup = e.currentTarget.dataset.item;
    this.setData({
      assignTarget: signup,
      showAssignPanel: true,
      assignClanOptions: this.getClanOptions()
    });
  },

  getClanOptions() {
    const { event } = this.data;
    if (event && event.clans && event.clans.length > 0) {
      return event.clans.map(c => ({
        tag: c.clanTag,
        name: c.clanName || c.clanTag,
        league: c.warLeagueNameText || ''
      }));
    }
    return [];
  },

  closeAssignPanel() {
    this.setData({ showAssignPanel: false, assignTarget: null });
  },

  selectClan(e) {
    const { tag, name } = e.currentTarget.dataset;
    const { assignTarget } = this.data;

    wx.showModal({
      title: '确认分配',
      content: `将 ${assignTarget.playerName} 分配到 ${name}？`,
      success: (res) => {
        if (res.confirm) {
          this.doAssign(assignTarget._id, tag, name);
        }
      }
    });
  },

  doAssign(signupId, clanTag, clanName) {
    wx.showLoading({ title: '分配中...' });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: {
        action: 'assignClan',
        signupId,
        assignedClanTag: clanTag,
        assignedClanName: clanName
      },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '分配成功', icon: 'success' });
          this.closeAssignPanel();
          leagueDomain.invalidateAssignmentChanged(this.data.eventId);
          this.loadData(this.data.eventId, { preferCache: false, forceRefresh: true });
        } else {
          wx.showToast({ title: (res.result && res.result.message) || '分配失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络请求失败', icon: 'none' });
      }
    });
  },

  // ========== 导出 Excel ==========

  exportExcel() {
    if (!this.data.isLeader) {
      wx.showToast({ title: '仅首领/副手可操作', icon: 'none' });
      return;
    }

    const { signups } = this.data;
    if (!signups.length) {
      wx.showToast({ title: '暂无报名数据', icon: 'none' });
      return;
    }

    const headers = ['玩家名称', '标签', '大本等级', '可出战王总级', '黑油匹配值', '报名联赛', '当前部落', '分配部落', '备注'];
    const rows = signups.map(s => [
      s.playerName || '',
      s.playerTag || '',
      s.townHallLevel || '',
      s.availableHeroTotalLevel || 0,
      s.darkElixirMatchValue !== null ? s.darkElixirMatchValue : '',
      s.leaguePreferenceText || s.preferredClanName || '',
      s.currentClanName || '',
      s.assignedClanName || '',
      s.note || ''
    ]);

    const csvContent = [headers, ...rows].map(row =>
      row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
    ).join('\n');

    const BOM = '﻿';
    const fs = wx.getFileSystemManager();
    const filePath = `${wx.env.USER_DATA_PATH}/CWL分配名单_${this.data.event ? this.data.event.season : '导出'}.csv`;

    fs.writeFile({
      filePath,
      data: BOM + csvContent,
      encoding: 'utf8',
      success: () => {
        wx.openDocument({
          filePath,
          fileType: 'csv',
          showMenu: true,
          success: () => wx.showToast({ title: '已导出', icon: 'success' }),
          fail: () => wx.showToast({ title: '打开文件失败', icon: 'none' })
        });
      },
      fail: () => wx.showToast({ title: '导出失败', icon: 'none' })
    });
  },

  onPullDownRefresh() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId, { preferCache: false, forceRefresh: true })
        .then(() => {
          wx.stopPullDownRefresh();
        })
        .catch(() => {
          wx.stopPullDownRefresh();
        });
    } else {
      wx.stopPullDownRefresh();
    }
  }
});
