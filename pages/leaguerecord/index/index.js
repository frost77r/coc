const {
  formatNumber,
  translateBattleType,
  translateResourceName,
  formatLeagueSeason,
  translateLeagueTierId,
  translateLeagueName,
  translateLeagueTierName
} = require('../../../utils/cocI18n');

// 获取资源数量
function getResourceAmount(list, name) {
  if (!Array.isArray(list)) return 0;
  const item = list.find(r => r.name === name);
  return item ? (item.amount || 0) : 0;
}

// 规范化 battlelog 记录
function normalizeBattleLogItem(item, index) {
  const stars = Number(item.stars || 0);
  return {
    id: index,
    battleType: item.battleType || '',
    battleTypeText: translateBattleType(item.battleType),
    attack: !!item.attack,
    directionText: item.attack ? '进攻' : '防守',
    directionClass: item.attack ? 'attack' : 'defense',
    armyShareCode: item.armyShareCode || '',
    opponentPlayerTag: item.opponentPlayerTag || '',
    stars: stars,
    starText: '★'.repeat(stars) + '☆'.repeat(3 - stars),
    destructionPercentage: Number(item.destructionPercentage || 0),
    gold: getResourceAmount(item.lootedResources, 'Gold'),
    elixir: getResourceAmount(item.lootedResources, 'Elixir'),
    darkElixir: getResourceAmount(item.lootedResources, 'DarkElixir'),
    availableGold: getResourceAmount(item.availableLoot, 'Gold'),
    availableElixir: getResourceAmount(item.availableLoot, 'Elixir'),
    availableDarkElixir: getResourceAmount(item.availableLoot, 'DarkElixir'),
    raw: item
  };
}

// 规范化 leaguehistory 记录
function normalizeLeagueHistoryItem(item) {
  return {
    leagueSeasonId: item.leagueSeasonId,
    seasonText: formatLeagueSeason(item.leagueSeasonId),
    leagueTrophies: item.leagueTrophies || 0,
    leagueTierId: item.leagueTierId,
    leagueTierName: translateLeagueTierId(item.leagueTierId),
    placement: item.placement || 0,
    attackWins: item.attackWins || 0,
    attackLosses: item.attackLosses || 0,
    attackStars: item.attackStars || 0,
    defenseWins: item.defenseWins || 0,
    defenseLosses: item.defenseLosses || 0,
    defenseStars: item.defenseStars || 0,
    maxBattles: item.maxBattles || 0
  };
}

// 计算 battleSummary
function computeBattleSummary(rankedLogs) {
  if (!rankedLogs.length) return null;

  let attackCount = 0;
  let defenseCount = 0;
  let attackStars = 0;
  let defenseStars = 0;
  let totalDestruction = 0;
  let totalGold = 0;
  let totalElixir = 0;
  let totalDarkElixir = 0;

  rankedLogs.forEach(log => {
    if (log.attack) {
      attackCount++;
      attackStars += log.stars;
    } else {
      defenseCount++;
      defenseStars += log.stars;
    }
    totalDestruction += log.destructionPercentage;
    totalGold += log.gold;
    totalElixir += log.elixir;
    totalDarkElixir += log.darkElixir;
  });

  return {
    rankedCount: rankedLogs.length,
    attackCount,
    defenseCount,
    attackStars,
    defenseStars,
    avgDestruction: rankedLogs.length > 0 ? (totalDestruction / rankedLogs.length).toFixed(1) : 0,
    totalGold,
    totalElixir,
    totalDarkElixir
  };
}

// 计算 historySummary
function computeHistorySummary(history) {
  if (!history.length) return null;

  let bestPlacement = Infinity;
  let maxTrophies = 0;
  let totalAttackWins = 0;
  let totalDefenseLosses = 0;
  let totalDefenseStars = 0;

  history.forEach(h => {
    if (h.placement > 0 && h.placement < bestPlacement) {
      bestPlacement = h.placement;
    }
    if (h.leagueTrophies > maxTrophies) {
      maxTrophies = h.leagueTrophies;
    }
    totalAttackWins += h.attackWins;
    totalDefenseLosses += h.defenseLosses;
    totalDefenseStars += h.defenseStars;
  });

  return {
    seasonCount: history.length,
    bestPlacement: bestPlacement === Infinity ? 0 : bestPlacement,
    maxTrophies,
    totalAttackWins,
    totalDefenseLosses,
    totalDefenseStars
  };
}

Page({
  data: {
    loading: true,
    error: null,
    playerTag: '',

    // 玩家资料
    player: null,
    playerProcessed: null,

    // Tabs
    activeTab: 'battlelog',
    tabs: [
      { key: 'battlelog', name: '近期战报' },
      { key: 'history', name: '赛季历史' },
      { key: 'verify', name: '账号验证' }
    ],

    // 战报
    battleLogs: [],
    rankedLogs: [],
    filteredLogs: [],
    battleSummary: null,
    directionFilter: 'all',
    battleLoading: false,

    // 赛季历史
    leagueHistory: [],
    historySummary: null,
    historyLoading: false,

    // Token 验证
    tokenInput: '',
    verifyResult: null,
    verifying: false
  },

  onLoad(options) {
    const tag = options.playerTag || '';
    this.setData({ playerTag: decodeURIComponent(tag) });
    this.loadData();
  },

  onRetry() {
    this.loadData(true);
  },

  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 排位赛详情',
      path: '/pages/index/index'
    };
  },

  onPullDownRefresh() {
    this.loadData(true);
  },

  loadData(refresh = false) {
    const tag = this.data.playerTag;
    if (!tag) {
      this.setData({ loading: false, error: '缺少玩家标签' });
      return;
    }

    if (!refresh) {
      this.setData({ loading: true, error: null });
    }

    // 并行加载三个数据源
    Promise.all([
      this.loadPlayer(),
      this.loadBattleLog(),
      this.loadLeagueHistory()
    ]).then(() => {
      this.setData({ loading: false });
      if (refresh) {
        wx.stopPullDownRefresh();
        wx.showToast({ title: '已刷新', icon: 'success', duration: 1500 });
      }
    }).catch(err => {
      console.error('loadData 失败:', err);
      this.setData({
        loading: false,
        error: err.message || '加载数据失败'
      });
      if (refresh) wx.stopPullDownRefresh();
    });
  },

  loadPlayer() {
    const tag = this.data.playerTag;
    return new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'accountService',
        data: { action: 'getPlayerFull', playerTag: tag },
        success: (res) => {
          if (!res.result || !res.result.ok) {
            const msg = (res.result && res.result.message) || '获取玩家资料失败';
            reject(new Error(msg));
            return;
          }
          const player = res.result.data;
          const processed = this.normalizePlayerData(player);
          this.setData({ player, playerProcessed: processed });
          resolve(player);
        },
        fail: () => reject(new Error('网络请求失败'))
      });
    });
  },

  loadBattleLog() {
    const tag = this.data.playerTag;
    this.setData({ battleLoading: true });

    return new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: {
          action: 'getPlayerBattleLog',
          playerTag: tag
        },
        success: (res) => {
          const result = res.result || {};
          const items = (result.data && result.data.items) || [];
          const logs = items.map(normalizeBattleLogItem);
          const rankedLogs = logs.filter(item => item.battleType === 'ranked');
          const battleSummary = computeBattleSummary(rankedLogs);

          this.setData({
            battleLogs: logs,
            rankedLogs,
            filteredLogs: rankedLogs,
            battleSummary,
            battleLoading: false
          });
          resolve(logs);
        },
        fail: () => {
          this.setData({ battleLoading: false });
          resolve([]); // 不阻塞其他加载
        }
      });
    });
  },

  loadLeagueHistory() {
    const tag = this.data.playerTag;
    this.setData({ historyLoading: true });

    return new Promise((resolve, reject) => {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: {
          action: 'getPlayerLeagueHistory',
          playerTag: tag
        },
        success: (res) => {
          const result = res.result || {};
          const items = (result.data && result.data.items) || [];
          const history = items.map(normalizeLeagueHistoryItem)
            .sort((a, b) => b.leagueSeasonId - a.leagueSeasonId);
          const historySummary = computeHistorySummary(history);

          this.setData({
            leagueHistory: history,
            historySummary,
            historyLoading: false
          });
          resolve(history);
        },
        fail: () => {
          this.setData({ historyLoading: false });
          resolve([]); // 不阻塞其他加载
        }
      });
    });
  },

  normalizePlayerData(player) {
    if (!player) return null;

    // 段位信息
    const leagueTier = player.leagueTier || {};
    const league = player.league || {};

    return {
      ...player,
      name: player.name || '未知',
      tag: player.tag || '',
      trophies: player.trophies || 0,
      trophiesText: formatNumber(player.trophies || 0),
      bestTrophies: player.bestTrophies || 0,
      bestTrophiesText: formatNumber(player.bestTrophies || 0),
      leagueNameText: translateLeagueName(league.name),
      leagueTierNameText: translateLeagueTierName(leagueTier.name),
      leagueIconUrl: league.iconUrls ? (league.iconUrls.medium || league.iconUrls.small || league.iconUrls.tiny || '') : '',
      leagueTierIconUrl: leagueTier.iconUrls ? (leagueTier.iconUrls.large || leagueTier.iconUrls.small || '') : ''
    };
  },

  // Tab 切换
  switchTab(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeTab: key });
  },

  // 方向筛选
  filterDirection(e) {
    const filter = e.currentTarget.dataset.filter;
    const rankedLogs = this.data.rankedLogs;
    let filtered;

    if (filter === 'attack') {
      filtered = rankedLogs.filter(log => log.attack);
    } else if (filter === 'defense') {
      filtered = rankedLogs.filter(log => !log.attack);
    } else {
      filtered = rankedLogs;
    }

    this.setData({
      directionFilter: filter,
      filteredLogs: filtered
    });
  },

  // Token 验证
  onTokenInput(e) {
    this.setData({ tokenInput: e.detail.value });
  },

  verifyPlayerToken() {
    const token = (this.data.tokenInput || '').trim();
    if (!token) {
      wx.showToast({ title: '请输入 API Token', icon: 'none' });
      return;
    }

    this.setData({ verifying: true, verifyResult: null });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: {
        action: 'verifyToken',
        playerTag: this.data.playerTag,
        tag: this.data.playerTag,
        token
      },
      success: (res) => {
        const result = res.result || {};
        this.setData({
          verifying: false,
          verifyResult: result.ok ? result.data : { status: 'error', message: result.message || '验证失败' }
        });
      },
      fail: () => {
        this.setData({
          verifying: false,
          verifyResult: { status: 'error', message: '网络请求失败' }
        });
      }
    });
  },

  formatNumber
});
