Page({
  data: {
    adminCode: '',
    authenticated: false,
    clanTag: '',
    records: [],
    filteredRecords: [],
    totalCount: 0,
    signupCount: 0,
    substituteCount: 0,
    leaveCount: 0,
    statusFilter: '',
    modeFilter: '',
    generatedList: '',
    generatedListTitle: '',
    loadingAuth: false,
    loadingList: false,
    loaded: false
  },

  onLoad() {
    const cached = wx.getStorageSync('clanTag');
    if (cached) {
      this.setData({ clanTag: cached });
    }
  },

  onAdminCodeInput(e) { this.setData({ adminCode: e.detail.value }); },
  onClanTagInput(e) { this.setData({ clanTag: e.detail.value }); },

  checkAdmin() {
    const code = this.data.adminCode.trim();
    if (!code) {
      wx.showToast({ title: '请输入管理口令', icon: 'none' });
      return;
    }

    let clanTag = this.data.clanTag.trim();
    if (clanTag && !clanTag.startsWith('#')) {
      clanTag = '#' + clanTag;
    }

    this.setData({ loadingAuth: true });

    wx.cloud.callFunction({
      name: 'adminService',
      data: {
        action: 'checkAdmin',
        adminCode: code,
        clanTag: clanTag || ''
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ authenticated: true });
          wx.showToast({ title: '验证成功', icon: 'success' });
          // 自动加载列表
          if (this.data.clanTag) {
            this.loadSignups();
          }
        } else {
          const msg = (res.result && res.result.message) || '验证失败';
          wx.showToast({ title: msg, icon: 'none' });
        }
      },
      fail: (err) => {
        console.error('验证失败:', err);
        wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingAuth: false });
      }
    });
  },

  loadSignups() {
    let clanTag = this.data.clanTag.trim();
    if (!clanTag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!clanTag.startsWith('#')) {
      clanTag = '#' + clanTag;
    }

    this.setData({ loadingList: true });

    wx.cloud.callFunction({
      name: 'adminService',
      data: {
        action: 'listSignups',
        adminCode: this.data.adminCode.trim(),
        clanTag: clanTag
      },
      success: (res) => {
        if (res.result && res.result.ok) {
          const records = res.result.records || [];
          this.setData({ records, loaded: true });
          this.applyFilters();
        } else {
          const msg = (res.result && res.result.message) || '加载失败';
          wx.showToast({ title: msg, icon: 'none' });
          if (msg.includes('口令')) {
            this.setData({ authenticated: false });
          }
        }
      },
      fail: (err) => {
        console.error('加载失败:', err);
        wx.showToast({ title: '网络请求失败，请稍后重试', icon: 'none' });
      },
      complete: () => {
        this.setData({ loadingList: false });
      }
    });
  },

  setStatusFilter(e) {
    this.setData({ statusFilter: e.currentTarget.dataset.value });
    this.applyFilters();
  },

  setModeFilter(e) {
    this.setData({ modeFilter: e.currentTarget.dataset.value });
    this.applyFilters();
  },

  applyFilters() {
    let filtered = this.data.records.slice();

    if (this.data.statusFilter) {
      filtered = filtered.filter(r => r.status === this.data.statusFilter);
    }
    if (this.data.modeFilter) {
      filtered = filtered.filter(r => r.mode === this.data.modeFilter);
    }

    // 按 townHallLevel 降序、heroTotalLevel 降序排序
    filtered.sort((a, b) => {
      if ((b.townHallLevel || 0) !== (a.townHallLevel || 0)) {
        return (b.townHallLevel || 0) - (a.townHallLevel || 0);
      }
      return (b.heroTotalLevel || 0) - (a.heroTotalLevel || 0);
    });

    // 统计（基于全部记录）
    const all = this.data.records;
    const signupCount = all.filter(r => r.status === '报名').length;
    const substituteCount = all.filter(r => r.status === '替补').length;
    const leaveCount = all.filter(r => r.status === '请假').length;

    this.setData({
      filteredRecords: filtered,
      totalCount: all.length,
      signupCount,
      substituteCount,
      leaveCount,
      generatedList: '',
      generatedListTitle: ''
    });
  },

  generateList(count) {
    // 只选 status=报名 且 mode != 不参加
    let eligible = this.data.records.filter(r => {
      return r.status === '报名' && r.mode !== '不参加';
    });

    // 按 townHallLevel 降序、heroTotalLevel 降序
    eligible.sort((a, b) => {
      if ((b.townHallLevel || 0) !== (a.townHallLevel || 0)) {
        return (b.townHallLevel || 0) - (a.townHallLevel || 0);
      }
      return (b.heroTotalLevel || 0) - (a.heroTotalLevel || 0);
    });

    const selected = eligible.slice(0, count);

    if (selected.length === 0) {
      wx.showToast({ title: '暂无符合条件的报名', icon: 'none' });
      return;
    }

    const lines = selected.map((r, i) => {
      const name = r.playerName || '未知';
      const tag = r.playerTag || '';
      const th = r.townHallLevel ? 'TH' + r.townHallLevel : '';
      const hero = r.heroTotalLevel || 0;
      const time = r.availableTime || '';
      const note = r.note || '';
      const upgrading = r.heroUpgrading === '是' ? '英雄升级中' : '';

      let line = `${i + 1}. ${name} ${tag} ${th} 英雄${hero}`;
      if (time) line += `｜${time}`;
      if (upgrading) line += `｜${upgrading}`;
      if (note) line += `｜${note}`;
      return line;
    });

    this.setData({
      generatedList: lines.join('\n'),
      generatedListTitle: `${count} 人名单（已选 ${selected.length} 人）`
    });
  },

  generateList15() { this.generateList(15); },
  generateList30() { this.generateList(30); },

  copyList() {
    if (!this.data.generatedList) return;

    wx.setClipboardData({
      data: this.data.generatedList,
      success: () => {
        wx.showToast({ title: '已复制到剪贴板', icon: 'success' });
      }
    });
  },

  // 复制标签
  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  }
});
