// pages/league/stats/stats.js
// CWL 战绩统计 - 联赛结束后的数据汇总

const { formatNumber } = require('../../../utils/cocI18n');

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    leagueGroup: null,
    stats: null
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
              this.loadLeagueGroup(player.clanTag);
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
      this.loadLeagueGroup(clanTag);
    }
  },

  loadLeagueGroup(tag) {
    this.setData({ loading: true, error: '' });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getLeagueGroup', tag },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          this.setData({ error: result.message || '暂无联赛数据', loading: false });
          return;
        }
        const group = result.data;
        this.setData({ leagueGroup: group, loading: false });
        if (group.rounds && group.rounds.length > 0) {
          this.loadAllWarStats(group);
        }
      },
      fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
    });
  },

  loadAllWarStats(group) {
    const allWarTags = [];
    group.rounds.forEach(round => {
      (round.warTags || []).forEach(tag => {
        if (tag && tag !== '#0') allWarTags.push(tag);
      });
    });

    if (allWarTags.length === 0) return;

    const promises = allWarTags.map(warTag =>
      new Promise((resolve) => {
        wx.cloud.callFunction({
          name: 'cocApiService',
          data: { action: 'getLeagueWar', warTag },
          success: (res) => resolve({ warTag, result: res.result }),
          fail: () => resolve({ warTag, result: { ok: false } })
        });
      })
    );

    Promise.all(promises).then(results => {
      const memberStats = {};
      let totalStars = 0;
      let totalDestruction = 0;
      let totalAttacks = 0;
      let wins = 0;
      let losses = 0;

      results.forEach(({ result }) => {
        if (!result.ok || !result.data) return;
        const war = result.data;

        // 判断输赢
        if (war.state === 'warEnded') {
          const myStars = (war.clan || {}).stars || 0;
          const oppStars = (war.opponent || {}).stars || 0;
          if (myStars > oppStars) wins++;
          else if (myStars < oppStars) losses++;
        }

        // 统计我方成员
        const members = (war.clan || {}).members || [];
        members.forEach(m => {
          if (!memberStats[m.tag]) {
            memberStats[m.tag] = {
              tag: m.tag, name: m.name,
              townHallLevel: m.townHallLevel,
              attacks: 0, stars: 0, destruction: 0, threeStars: 0
            };
          }
          (m.attacks || []).forEach(a => {
            memberStats[m.tag].attacks++;
            memberStats[m.tag].stars += a.stars || 0;
            memberStats[m.tag].destruction += a.destructionPercentage || 0;
            if (a.stars === 3) memberStats[m.tag].threeStars++;
            totalStars += a.stars || 0;
            totalDestruction += a.destructionPercentage || 0;
            totalAttacks++;
          });
        });
      });

      const sortedMembers = Object.values(memberStats).map(m => ({
        ...m,
        avgDestruction: m.attacks > 0 ? Math.round(m.destruction / m.attacks) : 0
      })).sort((a, b) => b.stars - a.stars);

      this.setData({
        stats: {
          members: sortedMembers,
          totalStars,
          totalAttacks,
          totalDestruction,
          wins,
          losses,
          avgDestruction: totalAttacks > 0 ? Math.round(totalDestruction / totalAttacks) : 0
        }
      });
    });
  },

  onRefresh() {
    if (this.data.clanTag) this.loadLeagueGroup(this.data.clanTag);
  },

  onPullDownRefresh() {
    this.onRefresh();
    wx.stopPullDownRefresh();
  }
});
