const { formatNumber } = require('../../utils/cocI18n');

Page({
  data: {
    loading: true,
    error: null,
    playerTag: '',
    player: null,
    // 传奇杯数据
    legendStats: null,
    // 当前联赛
    leagueInfo: null,
    // 建筑大师联赛
    builderLeagueInfo: null,
    // 格式化后的展示数据
    displayData: null,
  },

  onLoad(options) {
    const tag = options.playerTag || '';
    this.setData({ playerTag: decodeURIComponent(tag) });
    this.loadData();
  },

  loadData() {
    const tag = this.data.playerTag;
    if (!tag) {
      this.setData({ loading: false, error: '缺少玩家标签' });
      return;
    }

    this.setData({ loading: true, error: null });
    wx.cloud.callFunction({
      name: 'accountService',
      data: { action: 'getPlayerFull', playerTag: tag },
      success: (res) => {
        if (!res.result || !res.result.ok) {
          this.setData({ loading: false, error: (res.result && res.result.message) || '获取数据失败' });
          return;
        }
        const player = res.result.data;
        this.processData(player);
      },
      fail: () => {
        this.setData({ loading: false, error: '网络请求失败' });
      }
    });
  },

  processData(player) {
    // 传奇杯统计
    const ls = player.legendStatistics || {};
    const legendStats = {
      legendTrophies: ls.legendTrophies || 0,
      // 当前赛季
      currentSeason: ls.currentSeason ? {
        id: ls.currentSeason.id || '',
        trophies: ls.currentSeason.trophies || 0,
      } : null,
      // 上个赛季
      previousSeason: ls.previousSeason ? {
        id: ls.previousSeason.id || '',
        trophies: ls.previousSeason.trophies || 0,
      } : null,
      // 最佳赛季
      bestSeason: ls.bestSeason ? {
        id: ls.bestSeason.id || '',
        trophies: ls.bestSeason.trophies || 0,
        rank: ls.bestSeason.rank || 0,
      } : null,
    };

    // 当前联赛信息
    const league = player.league || {};
    const leagueTier = player.leagueTier || {};
    const leagueInfo = {
      name: league.name || '未排名',
      id: league.id || 0,
      iconUrl: (league.iconUrls && (league.iconUrls.medium || league.iconUrls.small || league.iconUrls.tiny)) || '',
      tierName: leagueTier.name || '',
      tier: leagueTier.tier || 0,
      iconUrlTier: (leagueTier.iconUrls && (leagueTier.iconUrls.large || leagueTier.iconUrls.small)) || '',
    };

    // 建筑大师联赛
    const bbl = player.builderBaseLeague || {};
    const builderLeagueInfo = {
      name: bbl.name || '未排名',
      id: bbl.id || 0,
      iconUrl: (bbl.iconUrls && (bbl.iconUrls.medium || bbl.iconUrls.small || bbl.iconUrls.tiny)) || '',
    };

    // 汇总数据
    const displayData = {
      // 主世界
      homeTrophies: player.trophies || 0,
      homeTrophiesText: formatNumber(player.trophies || 0),
      bestHomeTrophies: player.bestTrophies || 0,
      bestHomeTrophiesText: formatNumber(player.bestTrophies || 0),
      // 建筑大师
      builderTrophies: player.builderBaseTrophies || 0,
      builderTrophiesText: formatNumber(player.builderBaseTrophies || 0),
      bestBuilderTrophies: player.bestBuilderBaseTrophies || 0,
      bestBuilderTrophiesText: formatNumber(player.bestBuilderBaseTrophies || 0),
      // 进攻/防守
      attackWins: player.attackWins || 0,
      attackWinsText: formatNumber(player.attackWins || 0),
      defenseWins: player.defenseWins || 0,
      defenseWinsText: formatNumber(player.defenseWins || 0),
      warStars: player.warStars || 0,
      warStarsText: formatNumber(player.warStars || 0),
      // 捐兵
      donations: player.donations || 0,
      donationsText: formatNumber(player.donations || 0),
      donationsReceived: player.donationsReceived || 0,
      donationsReceivedText: formatNumber(player.donationsReceived || 0),
    };

    this.setData({
      loading: false,
      player,
      legendStats,
      leagueInfo,
      builderLeagueInfo,
      displayData,
    });
  },

  onRetry() {
    this.loadData();
  },

  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 排位赛战绩',
      path: '/pages/index/index'
    };
  }
});
