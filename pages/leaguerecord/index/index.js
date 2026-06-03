const {
  formatNumber,
  translateBattleType,
  translateResourceName,
  formatLeagueSeason,
  translateLeagueTierId,
  translateLeagueName,
  translateLeagueTierName
} = require('../../../utils/cocI18n');

// 安全获取资源数量
function getResourceAmount(list, name) {
  if (!Array.isArray(list)) return 0;
  const item = list.find(r => r.name === name);
  return item ? (Number(item.amount) || 0) : 0;
}

// 安全限定星数 0-3
function clampStars(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, Math.floor(n)));
}

// 生成星星数组
function makeStarsArray(stars) {
  return [0, 1, 2].map(i => ({
    index: i,
    filled: i < stars,
    text: i < stars ? '★' : '☆'
  }));
}

// 规范化 battlelog 记录
function normalizeBattleLogItem(item, index) {
  const stars = clampStars(item.stars);
  const destruction = Number(item.destructionPercentage || 0);
  const safeDestruction = Number.isFinite(destruction) ? destruction : 0;

  const gold = getResourceAmount(item.lootedResources, 'Gold');
  const elixir = getResourceAmount(item.lootedResources, 'Elixir');
  const darkElixir = getResourceAmount(item.lootedResources, 'DarkElixir');

  return {
    id: index,
    battleType: item.battleType || '',
    battleTypeText: translateBattleType(item.battleType),
    attack: !!item.attack,
    directionText: item.attack ? '进攻' : '防守',
    directionClass: item.attack ? 'attack' : 'defense',
    armyShareCode: item.armyShareCode || '',
    opponentPlayerTag: item.opponentPlayerTag || '',
    stars,
    starsArray: makeStarsArray(stars),
    starText: '★'.repeat(stars) + '☆'.repeat(3 - stars),
    destructionPercentage: safeDestruction,
    destructionText: safeDestruction.toFixed(1),
    gold,
    elixir,
    darkElixir,
    goldText: formatNumber(gold),
    elixirText: formatNumber(elixir),
    darkElixirText: formatNumber(darkElixir),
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
    leagueTrophies: Number(item.leagueTrophies) || 0,
    leagueTierId: item.leagueTierId,
    leagueTierName: translateLeagueTierId(item.leagueTierId),
    placement: Number(item.placement) || 0,
    attackWins: Number(item.attackWins) || 0,
    attackLosses: Number(item.attackLosses) || 0,
    attackStars: Number(item.attackStars) || 0,
    defenseWins: Number(item.defenseWins) || 0,
    defenseLosses: Number(item.defenseLosses) || 0,
    defenseStars: Number(item.defenseStars) || 0,
    maxBattles: Number(item.maxBattles) || 0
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

  const avgDestruction = rankedLogs.length > 0 ? (totalDestruction / rankedLogs.length).toFixed(1) : '0.0';

  return {
    rankedCount: rankedLogs.length,
    attackCount,
    defenseCount,
    attackStars,
    defenseStars,
    avgDestruction,
    avgDestructionText: avgDestruction,
    totalGold,
    totalElixir,
    totalDarkElixir,
    totalGoldText: formatNumber(totalGold),
    totalElixirText: formatNumber(totalElixir),
    totalDarkElixirText: formatNumber(totalDarkElixir)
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
    bestPlacementText: bestPlacement === Infinity ? '-' : String(bestPlacement),
    maxTrophies,
    maxTrophiesText: formatNumber(maxTrophies),
    totalAttackWins,
    totalAttackWinsText: formatNumber(totalAttackWins),
    totalDefenseLosses,
    totalDefenseLossesText: formatNumber(totalDefenseLosses),
    totalDefenseStars,
    totalDefenseStarsText: formatNumber(totalDefenseStars)
  };
}

Page({
  data: {
    loading: true,
    error: null,
    playerTag: '',
    bindingStatus: null, // 账号绑定状态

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
    battleError: '',

    // 赛季历史
    leagueHistory: [],
    historySummary: null,
    historyLoading: false,
    historyError: '',

    // Token 验证
    tokenInput: '',
    verifyResult: null,
    verifying: false
  },

  onLoad(options) {
    const tag = options.playerTag || '';
    const playerTag = decodeURIComponent(tag);
    this.setData({ playerTag });
    this.checkBindingAndLoad(playerTag);
  },

  // 检查绑定状态后加载数据
  checkBindingAndLoad(playerTag) {
    this.setData({ loading: true, error: null });

    wx.cloud.callFunction({
      name: 'accountService',
      data: {
        action: 'getPlayerBindingStatus',
        playerTag: playerTag
      },
      success: (res) => {
        const status = res.result || {};
        this.setData({ bindingStatus: status });

        if (status.isBound) {
          // 已认证绑定，加载数据
          this.loadData();
        } else if (status.isFollowed) {
          // 已关注但未认证
          this.setData({
            loading: false,
            error: 'needUpgrade'
          });
        } else {
          // 未添加账号
          this.setData({
            loading: false,
            error: 'needBind'
          });
        }
      },
      fail: () => {
        this.setData({
          loading: false,
          error: '网络请求失败'
        });
      }
    });
  },

  // 去升级绑定
  goUpgradeBind() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  // 去绑定账号
  goBindAccount() {
    wx.navigateTo({ url: '/pages/village/bind/bind' });
  },

  onRetry() {
    this.checkBindingAndLoad(this.data.playerTag);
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
      if (refresh) wx.stopPullDownRefresh();
      return;
    }

    if (!refresh) {
      this.setData({
        loading: true,
        error: null,
        battleError: '',
        historyError: ''
      });
    }

    Promise.allSettled([
      this.loadPlayer(),
      this.loadBattleLog(),
      this.loadLeagueHistory()
    ]).then((results) => {
      const playerFailed = results[0].status === 'rejected';

      this.setData({
        loading: false,
        error: playerFailed && !this.data.player ? ((results[0].reason && results[0].reason.message) || '获取玩家资料失败') : null
      });

      if (refresh) {
        wx.stopPullDownRefresh();
        wx.showToast({ title: '已刷新', icon: 'success', duration: 1500 });
      }
    }).catch(() => {
      this.setData({ loading: false, error: '加载数据失败' });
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

    return new Promise((resolve) => {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: {
          action: 'getPlayerBattleLog',
          playerTag: tag
        },
        success: (res) => {
          const result = res.result || {};

          if (!result.ok) {
            this.setData({
              battleLoading: false,
              battleError: result.message || '读取近期战报失败',
              battleLogs: [],
              rankedLogs: [],
              filteredLogs: [],
              battleSummary: null
            });
            resolve([]);
            return;
          }

          const items = result.data && Array.isArray(result.data.items) ? result.data.items : [];
          const logs = items.map(normalizeBattleLogItem);
          const rankedLogs = logs.filter(item => item.battleType === 'ranked');
          const battleSummary = computeBattleSummary(rankedLogs);

          this.setData({
            battleLogs: logs,
            rankedLogs,
            filteredLogs: this.applyDirectionFilter(rankedLogs, this.data.directionFilter),
            battleSummary,
            battleLoading: false,
            battleError: ''
          });
          resolve(logs);
        },
        fail: () => {
          this.setData({
            battleLoading: false,
            battleError: '网络请求失败，无法读取近期战报'
          });
          resolve([]);
        }
      });
    });
  },

  loadLeagueHistory() {
    const tag = this.data.playerTag;
    this.setData({ historyLoading: true });

    return new Promise((resolve) => {
      wx.cloud.callFunction({
        name: 'cocApiService',
        data: {
          action: 'getPlayerLeagueHistory',
          playerTag: tag
        },
        success: (res) => {
          const result = res.result || {};

          if (!result.ok) {
            this.setData({
              historyLoading: false,
              historyError: result.message || '读取赛季历史失败',
              leagueHistory: [],
              historySummary: null
            });
            resolve([]);
            return;
          }

          const items = result.data && Array.isArray(result.data.items) ? result.data.items : [];
          const history = items.map(normalizeLeagueHistoryItem)
            .sort((a, b) => Number(b.leagueSeasonId || 0) - Number(a.leagueSeasonId || 0));
          const historySummary = computeHistorySummary(history);

          this.setData({
            leagueHistory: history,
            historySummary,
            historyLoading: false,
            historyError: ''
          });
          resolve(history);
        },
        fail: () => {
          this.setData({
            historyLoading: false,
            historyError: '网络请求失败，无法读取赛季历史'
          });
          resolve([]);
        }
      });
    });
  },

  normalizePlayerData(player) {
    if (!player) return null;

    const leagueTier = player.leagueTier || {};
    const league = player.league || {};

    return {
      ...player,
      name: player.name || '未知',
      tag: player.tag || '',
      trophies: Number(player.trophies) || 0,
      trophiesText: formatNumber(player.trophies || 0),
      bestTrophies: Number(player.bestTrophies) || 0,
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
  applyDirectionFilter(logs, filter) {
    const list = Array.isArray(logs) ? logs : [];
    if (filter === 'attack') return list.filter(log => log.attack);
    if (filter === 'defense') return list.filter(log => !log.attack);
    return list;
  },

  filterDirection(e) {
    const filter = e.currentTarget.dataset.filter || 'all';
    const filtered = this.applyDirectionFilter(this.data.rankedLogs, filter);
    this.setData({
      directionFilter: filter,
      filteredLogs: filtered
    });
  },

  // 复制配兵链接
  copyArmyCode(e) {
    const code = e.currentTarget.dataset.code;
    if (!code) {
      wx.showToast({ title: '无配兵代码', icon: 'none' });
      return;
    }
    const link = `https://link.clashofclans.com/cn?action=CopyArmy&army=${code}`;
    wx.setClipboardData({
      data: link,
      success: () => {
        wx.showToast({ title: '配兵链接已复制', icon: 'success' });
      }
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
          tokenInput: '',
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
