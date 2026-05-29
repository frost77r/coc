// pages/warlog/index/index.js
// 战争日志 - 部落历史对战记录

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    wars: [],
    hasMore: false,
    cursor: ''
  },

  onLoad() {
    this.detectClan();
  },

  detectClan() {
    const clanTag = wx.getStorageSync('selectedClanTag') || '';
    if (!clanTag) {
      wx.cloud.callFunction({
        name: 'accountService',
        data: { action: 'listPlayers' },
        success: (res) => {
          const result = res.result || {};
          if (result.ok && result.players && result.players.length > 0) {
            const player = result.players[0];
            if (player.clanTag) {
              this.loadWarLog(player.clanTag);
            } else {
              this.setData({ error: '请先绑定部落', loading: false });
            }
          } else {
            this.setData({ error: '请先绑定玩家账号', loading: false });
          }
        },
        fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
      });
    } else {
      this.loadWarLog(clanTag);
    }
  },

  loadWarLog(tag, after) {
    if (!after) this.setData({ loading: true, error: '' });
    this.setData({ clanTag: tag });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: {
        action: 'getWarLog',
        tag,
        limit: 10,
        after: after || undefined
      },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.data) {
          const items = (result.data.items || []).map(w => this.normalizeWar(w));
          const paging = result.data.paging || {};
          const newWars = after ? [...this.data.wars, ...items] : items;
          this.setData({
            wars: newWars,
            hasMore: !!(paging.cursors && paging.cursors.after),
            cursor: (paging.cursors && paging.cursors.after) || '',
            loading: false
          });
        } else {
          if (!after) {
            this.setData({ error: (result && result.message) || '暂无战争日志', loading: false });
          } else {
            this.setData({ loading: false });
          }
        }
      },
      fail: () => { this.setData({ error: after ? '' : '网络请求失败', loading: false }); }
    });
  },

  normalizeWar(w) {
    const ourClan = w.clan || {};
    const oppClan = w.opponent || {};
    const ourStars = ourClan.stars || 0;
    const oppStars = oppClan.stars || 0;
    const ourDest = ourClan.destructionPercentage || 0;
    const oppDest = oppClan.destructionPercentage || 0;

    let result = 'draw';
    let resultText = '平局';
    if (ourStars > oppStars || (ourStars === oppStars && ourDest > oppDest)) {
      result = 'win';
      resultText = '胜利';
    } else if (ourStars < oppStars || (ourStars === oppStars && ourDest < oppDest)) {
      result = 'lose';
      resultText = '失败';
    }

    return {
      ...w,
      result,
      resultText,
      teamSize: w.teamSize || 0,
      endTimeText: this.formatDate(w.endTime),
      ourName: ourClan.name || '我方',
      oppName: oppClan.name || '敌方',
      ourStars,
      oppStars,
      ourDest: Math.round(ourDest * 10) / 10,
      oppDest: Math.round(oppDest * 10) / 10,
      expEarned: ourClan.expEarned || 0
    };
  },

  formatDate(isoStr) {
    if (!isoStr) return '';
    return isoStr.substring(0, 4) + '-' + isoStr.substring(4, 6) + '-' + isoStr.substring(6, 8);
  },

  loadMore() {
    if (this.data.hasMore && this.data.clanTag && !this.data.loading) {
      this.loadWarLog(this.data.clanTag, this.data.cursor);
    }
  },

  onRefresh() {
    if (this.data.clanTag) this.loadWarLog(this.data.clanTag);
  },

  onPullDownRefresh() {
    this.onRefresh();
    wx.stopPullDownRefresh();
  },

  onRetry() {
    this.setData({ error: '', loading: true });
    this.detectClan();
  }
});
