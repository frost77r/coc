// pages/league/roster/roster.js
// CWL 人员调整 - 查看和管理联赛报名阵容

const { translateWarLeagueName } = require('../../../utils/cocI18n');

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    clanName: '',
    leagueGroup: null,
    rounds: [],
    selectedRound: 0,
    warDetails: {},
    loadingWar: false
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
              this.setData({ clanTag: player.clanTag, clanName: player.clanName || '' });
              this.loadLeagueGroup(player.clanTag);
            } else {
              this.setData({ error: '请先绑定部落', loading: false });
            }
          } else {
            this.setData({ error: '请先绑定玩家账号', loading: false });
          }
        },
        fail: () => {
          this.setData({ error: '网络请求失败', loading: false });
        }
      });
    } else {
      this.setData({ clanTag });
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
        if (!group.rounds || group.rounds.length === 0) {
          this.setData({ error: '当前没有联赛轮次', loading: false });
          return;
        }

        this.setData({
          leagueGroup: group,
          rounds: group.rounds,
          loading: false
        });

        // 默认选中第一个有战争的轮次
        const firstValidRound = group.rounds.findIndex(r =>
          r.warTags && r.warTags.some(t => t && t !== '#0')
        );
        this.setData({ selectedRound: firstValidRound >= 0 ? firstValidRound : 0 });
        this.loadRoundDetails(group, firstValidRound >= 0 ? firstValidRound : 0);
      },
      fail: () => {
        this.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  loadRoundDetails(group, roundIdx) {
    if (!group || !group.rounds || roundIdx >= group.rounds.length) return;

    const round = group.rounds[roundIdx];
    const validWarTags = (round.warTags || []).filter(t => t && t !== '#0');

    if (validWarTags.length === 0) {
      this.setData({ warDetails: {} });
      return;
    }

    this.setData({ loadingWar: true });

    // 加载所有战争详情
    const promises = validWarTags.map(warTag =>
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
      const warDetails = {};
      results.forEach(({ warTag, result }) => {
        if (result.ok && result.data) {
          warDetails[warTag] = result.data;
        }
      });
      this.setData({ warDetails, loadingWar: false });
    });
  },

  selectRound(e) {
    const idx = parseInt(e.currentTarget.dataset.idx);
    this.setData({ selectedRound: idx });
    this.loadRoundDetails(this.data.leagueGroup, idx);
  },

  getClanMembersForRound(group, roundIdx) {
    if (!group || !group.rounds || roundIdx >= group.rounds.length) return [];
    const round = group.rounds[roundIdx];
    const validWarTags = (round.warTags || []).filter(t => t && t !== '#0');
    if (validWarTags.length === 0) return [];

    // 从 warDetails 中收集所有参战成员
    const memberMap = {};
    validWarTags.forEach(warTag => {
      const war = this.data.warDetails[warTag];
      if (!war) return;

      const myClan = war.clan || {};
      const oppClan = war.opponent || {};

      (myClan.members || []).forEach(m => {
        if (!memberMap[m.tag]) {
          memberMap[m.tag] = {
            tag: m.tag,
            name: m.name,
            townHallLevel: m.townHallLevel,
            attacks: 0,
            stars: 0,
            destruction: 0,
            isMyClan: true
          };
        }
        (m.attacks || []).forEach(a => {
          memberMap[m.tag].attacks++;
          memberMap[m.tag].stars += a.stars || 0;
          memberMap[m.tag].destruction += a.destructionPercentage || 0;
        });
      });

      (oppClan.members || []).forEach(m => {
        if (!memberMap[m.tag]) {
          memberMap[m.tag] = {
            tag: m.tag,
            name: m.name,
            townHallLevel: m.townHallLevel,
            attacks: 0,
            stars: 0,
            destruction: 0,
            isMyClan: false
          };
        }
      });
    });

    return Object.values(memberMap);
  },

  formatCocTime(timeStr) {
    if (!timeStr) return '';
    try {
      const d = new Date(timeStr.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/, '$1-$2-$3T$4:$5:$6'));
      return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch (e) {
      return timeStr;
    }
  },

  onRefresh() {
    if (this.data.clanTag) {
      this.loadLeagueGroup(this.data.clanTag);
    }
  },

  onPullDownRefresh() {
    this.onRefresh();
    wx.stopPullDownRefresh();
  }
});
