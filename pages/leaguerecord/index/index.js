const {
  formatNumber,
  translateBattleType,
  translateResourceName,
  formatLeagueSeason,
  translateLeagueTierId,
  translateLeagueName,
  translateLeagueTierName
} = require('../../../utils/cocI18n');
const { parseArmyShareCode } = require('../../../utils/cocArmy');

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
    armyDetails: (() => {
      const details = parseArmyShareCode(item.armyShareCode || '');
      
      const makeCols = (items) => {
        const cols = [];
        for (let i = 0; i < items.length; i += 2) {
          cols.push({ top: items[i], bottom: items[i + 1] || null });
        }
        return cols;
      };

      details.heroCols = makeCols(details.heroes);
      details.troopCols = makeCols(details.troops);
      details.spellCols = makeCols(details.spells);
      details.ccCols = makeCols([...details.clanCastleTroops, ...details.clanCastleSpells]);

      return details;
    })(),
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
    opponentName: item.opponentName || '未知玩家',
    opponentClanName: item.opponentClanName || '未知部落',
    opponentClanIcon: item.opponentClanIcon || ''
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
    rankBattleOverview: null,
    rankBattleLoading: false,
    directionFilter: 'attack',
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
    this.loadData();
  },

  onRetry() {
    this.loadData();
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
      // 暂时注释掉排位大盘数据
      // this.loadRankBattleOverviewAsync(refresh)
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
    this.setData({ battleLoading: true, battleLogs: [], rankedLogs: [], filteredLogs: [] });

    return new Promise((resolve) => {
      wx.cloud.callFunction({
        name: 'rankService',
        data: {
          action: 'syncRankLogs',
          playerTag: tag
        },
        success: (res) => {
          const result = res.result || {};

          if (!result.ok) {
            this.setData({
              battleLoading: false,
              battleError: result.message || '读取近期战报失败',
              battleSummary: null
            });
            resolve([]);
            return;
          }

          // res.result.data 包含 enrichedLogs (有 rankData, logId, timestamp)
          const items = result.data && Array.isArray(result.data) ? result.data.map(log => log.rankData) : [];
          
          const currentPlayerLeagueIcon = this.data.playerProcessed 
            ? (this.data.playerProcessed.leagueTierIconUrl || this.data.playerProcessed.leagueIconUrl) 
            : '';

          const logs = items.map((item, index) => {
            const normalized = normalizeBattleLogItem(item, index);
            normalized.opponentLeagueIcon = currentPlayerLeagueIcon;
            return normalized;
          });

          const rankedLogs = logs.filter(item => item.battleType === 'ranked').reverse();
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
        fail: (err) => {
          console.error('云函数调用彻底失败:', err);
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
      leagueTierNameText: (leagueTier && leagueTier.id) ? translateLeagueTierId(leagueTier.id) : translateLeagueTierName(leagueTier.name),
      leagueIconUrl: league.iconUrls ? (league.iconUrls.medium || league.iconUrls.small || league.iconUrls.tiny || '') : '',
      leagueTierIconUrl: leagueTier.iconUrls ? (leagueTier.iconUrls.large || leagueTier.iconUrls.small || '') : ''
    };
  },

  // Tab 切换
  switchTab(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeTab: key });
  },

  loadRankBattleOverview(e) {
    let forceRefresh = false;
    if (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.force === 'true') {
      forceRefresh = true;
    }
    this.loadRankBattleOverviewAsync(forceRefresh);
  },

  loadRankBattleOverviewAsync(forceRefresh = false) {
    return new Promise((resolve) => {
      if (this.data.rankBattleLoading) {
        resolve();
        return;
      }
      this.setData({ rankBattleLoading: true });
      
      if (forceRefresh) {
        wx.showLoading({ title: '刷新战况...' });
      }

      wx.cloud.callFunction({
        name: "leagueBattleService",
        data: {
          action: "getPlayerRankBattleOverview",
          playerTag: this.data.playerTag,
          forceRefresh
        },
        success: (res) => {
          if (forceRefresh) wx.hideLoading(); // 先关闭 loading，再弹 toast
          if (res.result && res.result.ok && res.result.data) {
            this.setData({ rankBattleOverview: res.result.data });
            if (forceRefresh) wx.showToast({ title: '刷新成功', icon: 'success' });
          } else {
            if (forceRefresh) wx.showToast({ title: '刷新失败', icon: 'none' });
          }
          resolve();
        },
        fail: () => {
          if (forceRefresh) {
            wx.hideLoading();
            wx.showToast({ title: '网络请求失败', icon: 'none' });
          }
          resolve();
        },
        complete: () => {
          this.setData({ rankBattleLoading: false });
        }
      });
    });
  },

  // 方向筛选
  applyDirectionFilter(logs, filter) {
    const list = Array.isArray(logs) ? logs : [];
    if (filter === 'attack') return list.filter(log => log.attack);
    if (filter === 'defense') return list.filter(log => !log.attack);
    return [...list];
  },

  filterDirection(e) {
    const filter = e.currentTarget.dataset.filter;
    this.setData({
      directionFilter: filter,
      filteredLogs: this.applyDirectionFilter(this.data.rankedLogs, filter)
    });
  },

  // 跳转对手玩家详情
  goOpponentDetail(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.navigateTo({
        url: `/pages/player/detail/detail?tag=${encodeURIComponent(tag)}`
      });
    }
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

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  },

  formatNumber
});
