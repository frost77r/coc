// pages/league/manage/signups.js
// 报名名单 - 按联赛种类分类，无权限查看，首领/副手可分配部落+导出

Page({
  data: {
    eventId: '',
    event: null,
    signups: [],
    loading: false,

    // 按联赛种类分组
    leagueGroups: [],

    // 当前用户权限
    isLeader: false, // 是否首领/副手

    // 分配相关
    assignTarget: null, // 当前分配目标 signup
    assignClanOptions: [], // 可分配的部落列表
    showAssignPanel: false
  },

  onLoad(options) {
    if (options && options.id) {
      this.setData({ eventId: options.id });
      this.loadData(options.id);
    } else {
      this.loadCurrentEvent();
    }
  },

  onShow() {
    if (this.data.eventId) {
      this.loadData(this.data.eventId);
    }
  },

  loadCurrentEvent() {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getOpenMonthlyLeague' },
      success: (res) => {
        if (res.result && res.result.ok && res.result.event) {
          const event = res.result.event;
          this.setData({ eventId: event._id, event });
          this.loadData(event._id);
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => { this.setData({ loading: false }); }
    });
  },

  loadData(eventId) {
    this.setData({ loading: true });

    let loaded = 0;
    const checkDone = () => { loaded++; if (loaded >= 2) this.setData({ loading: false }); };

    // 加载赛事信息
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'getEvent', eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ event: res.result.event });
        }
      },
      complete: checkDone
    });

    // 加载报名名单（无需权限）
    wx.cloud.callFunction({
      name: 'leagueService',
      data: { action: 'listEventSignups', eventId },
      success: (res) => {
        if (res.result && res.result.ok) {
          const signups = (res.result.signups || []).map(s => this.normalizeSignup(s));
          this.setData({ signups });
          this.groupByLeague();
          this.checkPermission(signups);
        }
      },
      complete: checkDone
    });
  },

  normalizeSignup(s) {
    const heroesForWar = s.heroesForWar || [];
    const availableHeroTotalLevel = s.availableHeroTotalLevel
      || heroesForWar.filter(h => h.available !== false).reduce((sum, h) => sum + (h.level || 0), 0);

    return {
      ...s,
      availableHeroTotalLevel,
      darkElixirMatchValue: s.darkElixirMatchValue !== null && s.darkElixirMatchValue !== undefined
        ? s.darkElixirMatchValue : null,
      preferredClanName: s.preferredClanName || '听安排',
      currentClanName: s.currentClanName || '',
      assignedClanName: s.assignedClanName || '',
      assignedGroup: s.assignedGroup || '',
      leaguePreferenceText: s.leaguePreferenceText || s.preferredClanName || '听安排'
    };
  },

  // 检查当前用户是否为首领/副手
  checkPermission(signups) {
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'listPlayers' },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.players && result.players.length > 0) {
          const player = result.players[0];
          if (player.clanTag && player.role) {
            const role = player.role.toLowerCase();
            const isLeader = role === 'leader' || role === 'coleader' || role === 'admin';
            this.setData({ isLeader });
          }
        }
      }
    });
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

    // 按报名人数降序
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
        action: 'reviewSignup',
        signupId,
        assignedClanTag: clanTag,
        assignedClanName: clanName
      },
      success: (res) => {
        wx.hideLoading();
        if (res.result && res.result.ok) {
          wx.showToast({ title: '分配成功', icon: 'success' });
          this.closeAssignPanel();
          this.loadData(this.data.eventId);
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

    // 生成 CSV 内容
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

    // 添加 BOM 以支持中文
    const BOM = '\uFEFF';
    const fileContent = BOM + csvContent;

    // 写入临时文件并分享
    const fs = wx.getFileSystemManager();
    const filePath = `${wx.env.USER_DATA_PATH}/报名名单_${this.data.event ? this.data.event.season : '导出'}.csv`;

    fs.writeFile({
      filePath,
      data: fileContent,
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

  // ========== 用户查看分配结果 ==========

  onRefresh() {
    if (this.data.eventId) this.loadData(this.data.eventId);
  },

  onPullDownRefresh() {
    this.onRefresh();
    wx.stopPullDownRefresh();
  }
});
