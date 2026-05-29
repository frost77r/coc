// pages/capital/index/index.js
// 都城突袭 - 查看都城突袭周末记录

const { formatNumber } = require('../../../utils/cocI18n');

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    seasons: [],
    expandedIndex: -1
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
              this.loadSeasons(player.clanTag);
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
      this.loadSeasons(clanTag);
    }
  },

  loadSeasons(tag) {
    this.setData({ loading: true, error: '', clanTag: tag });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCapitalRaidSeasons', tag, limit: 10 },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.data) {
          const items = (result.data.items || []).map(s => this.normalizeSeason(s));
          this.setData({ seasons: items, loading: false });
        } else {
          this.setData({ error: (result && result.message) || '暂无都城突袭数据', loading: false });
        }
      },
      fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
    });
  },

  normalizeSeason(s) {
    // 计算总掠夺量
    const totalLoot = (s.members || []).reduce((sum, m) => sum + (m.capitalResourcesLooted || 0), 0);
    // 计算平均进攻次数
    const avgAttacks = s.members && s.members.length > 0
      ? Math.round((s.totalAttacks || 0) / s.members.length * 10) / 10
      : 0;
    // 找到 MVP（掠夺最多）
    let mvp = null;
    (s.members || []).forEach(m => {
      if (!mvp || (m.capitalResourcesLooted || 0) > (mvp.capitalResourcesLooted || 0)) {
        mvp = m;
      }
    });

    return {
      ...s,
      totalLoot,
      avgAttacks,
      mvp,
      stateText: this.translateState(s.state),
      startDate: this.formatDate(s.startTime),
      endDate: this.formatDate(s.endTime),
      // 预格式化显示值
      totalLootText: formatNumber(totalLoot),
      mvpLootText: mvp ? formatNumber(mvp.capitalResourcesLooted) : '0',
      membersFormatted: (s.members || []).map(m => ({
        ...m,
        lootText: formatNumber(m.capitalResourcesLooted)
      }))
    };
  },

  translateState(state) {
    const map = {
      'ongoing': '进行中',
      'ended': '已结束',
      'preparing': '准备中'
    };
    return map[state] || state;
  },

  formatDate(isoStr) {
    if (!isoStr) return '';
    // 格式: 20260522T070000.000Z
    const d = isoStr.substring(0, 4) + '-' + isoStr.substring(4, 6) + '-' + isoStr.substring(6, 8);
    return d;
  },

  toggleExpand(e) {
    const idx = e.currentTarget.dataset.index;
    const expandedIndex = this.data.expandedIndex === idx ? -1 : idx;
    this.setData({ expandedIndex });
  },

  onRefresh() {
    if (this.data.clanTag) this.loadSeasons(this.data.clanTag);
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
