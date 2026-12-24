const { callApi } = require('../../../utils/api');
var cocDomain = require('../../../utils/cache/domains/coc');
var cache = require('../../../utils/cache/index');
var keys = require('../../../utils/cache/keys');
var policies = require('../../../utils/cache/policies');
var formatNumber = require('../../../utils/cocI18n').formatNumber;
var translateBattleType = require('../../../utils/cocI18n').translateBattleType;
var translateResourceName = require('../../../utils/cocI18n').translateResourceName;
var formatLeagueSeason = require('../../../utils/cocI18n').formatLeagueSeason;
var translateLeagueTierId = require('../../../utils/cocI18n').translateLeagueTierId;
var translateLeagueName = require('../../../utils/cocI18n').translateLeagueName;
var translateLeagueTierName = require('../../../utils/cocI18n').translateLeagueTierName;
var parseArmyShareCode = require('../../../utils/cocArmy').parseArmyShareCode;
var iconService = require('../../../utils/cocIconService');
var haptics = require('../../../utils/haptics');

// ===== 传奇联赛日工具函数 =====

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatBJDateByUTCDate(date) {
  var y = date.getUTCFullYear();
  var m = pad2(date.getUTCMonth() + 1);
  var d = pad2(date.getUTCDate());
  return y + '-' + m + '-' + d;
}

function getCurrentLegendDate() {
  var now = new Date();
  var bjNow = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  if (bjNow.getUTCHours() < 13) {
    bjNow.setUTCDate(bjNow.getUTCDate() - 1);
  }
  return formatBJDateByUTCDate(bjNow);
}

function addDays(dateStr, delta) {
  var parts = dateStr.split('-').map(Number);
  var utc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  var next = new Date(utc + delta * 24 * 60 * 60 * 1000);
  return formatBJDateByUTCDate(next);
}

function getLegendDayRange(dateStr) {
  var parts = dateStr.split('-').map(Number);
  var startMs = Date.UTC(parts[0], parts[1] - 1, parts[2], 5, 0, 0, 0);
  var endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    startMs: startMs,
    endMs: endMs,
    displayText: dateStr + ' 13:00 - ' + addDays(dateStr, 1) + ' 13:00'
  };
}

function getCurrentRankedWeekDate() {
  return getRankedWeekDateByTime(Date.now());
}

function getRankedWeekRange(dateStr) {
  var parts = dateStr.split('-').map(Number);
  var startMs = Date.UTC(parts[0], parts[1] - 1, parts[2], 5, 0, 0, 0);
  var endMs = startMs + 7 * 24 * 60 * 60 * 1000;
  return {
    startMs: startMs,
    endMs: endMs,
    displayText: dateStr + ' 13:00 - ' + addDays(dateStr, 7) + ' 13:00'
  };
}

function getLegendDailyReportTtl(date) {
  var current = getCurrentLegendDate();
  var previous = addDays(current, -1);
  if (date === current) return policies.legend.dailyReportCurrent;
  if (date === previous) return policies.legend.dailyReportPrevious;
  return policies.legend.dailyReportHistory;
}

function getRankedReportTtl(scope, date) {
  if (scope === 'rankedWeek') {
    return date === getCurrentRankedWeekDate()
      ? policies.legend.dailyReportCurrent
      : policies.legend.dailyReportHistory;
  }
  return getLegendDailyReportTtl(date);
}

// ===== battleTimestamp 解析 =====

function parseBattleTimestamp(value) {
  if (!value) return 0;
  if (typeof value === 'number') {
    return value > 1e12 ? value : value * 1000;
  }
  var str = String(value).trim();
  var m = str.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/);
  if (m) {
    return Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6])
    );
  }
  var t = new Date(str).getTime();
  return Number.isFinite(t) ? t : 0;
}

function getBattleTimeMs(item) {
  if (!item) return 0;
  return parseBattleTimestamp(item.battleTimestamp || item.timestamp || item.time);
}

function formatBeijingTime(ms) {
  if (!ms) return '';
  var d = new Date(ms + 8 * 60 * 60 * 1000);
  return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}

function getLegendDateByBattleTime(ms) {
  if (!ms) return '';
  var bj = new Date(ms + 8 * 60 * 60 * 1000);
  if (bj.getUTCHours() < 13) {
    bj.setUTCDate(bj.getUTCDate() - 1);
  }
  return formatBJDateByUTCDate(bj);
}

function getRankedWeekDateByTime(ms) {
  if (!ms) return '';
  var bj = new Date(ms + 8 * 60 * 60 * 1000);
  var day = bj.getUTCDay();
  var daysSinceMonday = (day - 1 + 7) % 7;
  var candidate = new Date(Date.UTC(
    bj.getUTCFullYear(),
    bj.getUTCMonth(),
    bj.getUTCDate() - daysSinceMonday
  ));
  var range = getRankedWeekRange(formatBJDateByUTCDate(candidate));
  if (ms < range.startMs) {
    candidate = new Date(candidate.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (ms >= range.endMs) {
    candidate = new Date(candidate.getTime() + 7 * 24 * 60 * 60 * 1000);
  }
  return formatBJDateByUTCDate(candidate);
}

function getRankedWeekDateByBattleTime(ms) {
  return getRankedWeekDateByTime(ms);
}

function getReportDateByBattleTime(ms, scope) {
  return scope === 'legendDay'
    ? getLegendDateByBattleTime(ms)
    : getRankedWeekDateByBattleTime(ms);
}

// ===== 奖杯计算 =====

function calcLegendTrophy(stars, destructionPercentage) {
  var s = Number(stars || 0);
  var p = Math.max(0, Math.min(100, Number(destructionPercentage || 0)));
  if (s >= 3) return p >= 100 ? 40 : 0;
  if (s === 2) {
    if (p < 50) return 0;
    return Math.min(32, 16 + Math.floor((p - 50) / 3));
  }
  if (s === 1) {
    if (p < 1) return 0;
    return Math.min(15, 5 + Math.floor((p - 1) / 9));
  }
  if (s === 0) {
    if (p < 10) return 0;
    return Math.min(4, Math.floor(p / 10));
  }
  return 0;
}

function formatSigned(num) {
  var n = Number(num || 0);
  return n > 0 ? '+' + n : String(n);
}

function formatStars(stars) {
  var s = Math.max(0, Math.min(3, Math.floor(Number(stars || 0))));
  return s + '星';
}

function getLeagueTierNumber(playerOrProcessed) {
  var tier = playerOrProcessed && playerOrProcessed.leagueTier ? playerOrProcessed.leagueTier : {};
  var id = Number(tier.id || (playerOrProcessed && playerOrProcessed.leagueTierId) || 0);
  if (Number.isFinite(id) && id >= 105000001 && id <= 105000036) return id - 105000000;
  return 0;
}

function getRankedWeeklyBattleLimit(tierNumber) {
  var tier = Number(tierNumber || 0);
  if (tier >= 34 && tier <= 34) return 24;
  if (tier >= 35 && tier <= 35) return 30;
  if (tier >= 31) return 18;
  if (tier >= 28) return 14;
  if (tier >= 19) return 12;
  if (tier >= 13) return 10;
  if (tier >= 7) return 8;
  if (tier >= 1) return 6;
  return 0;
}

function isRankedBattle(item, playerProcessed) {
  if (!item) return false;
  var t = item.battleType || item.type || item.direction || '';
  if (playerProcessed && playerProcessed.isLegend1) return t === 'legend';
  if (playerProcessed && playerProcessed.isRanked) return t === 'ranked';
  return t === 'legend' || t === 'ranked';
}

function getReportScope(playerProcessed) {
  return playerProcessed && playerProcessed.isLegend1 ? 'legendDay' : 'rankedWeek';
}

function getSelectedReportDate(scope, mode) {
  if (scope === 'legendDay') {
    var current = getCurrentLegendDate();
    return mode === 'previous' ? addDays(current, -1) : current;
  }
  return getCurrentRankedWeekDate();
}

// ===== 传奇每日战况构建 =====

function isLegendBattle(item) {
  return item && item.battleType === 'legend';
}

function byBattleTimeAsc(a, b) {
  return (a.timeMs || 0) - (b.timeMs || 0);
}

function normalizeReportBattle(item, index, side, scope) {
  var timeMs = getBattleTimeMs(item);
  var attackScore = calcLegendTrophy(item.stars, item.destructionPercentage);
  var trophyValue = attackScore;
  var signed = attackScore;

  if (side === 'defense') {
    if (scope === 'rankedWeek') {
      trophyValue = Math.max(0, 40 - attackScore);
      signed = trophyValue;
    } else {
      signed = -attackScore;
    }
  }

  return {
    index: index,
    side: side,
    empty: false,
    opponentName: item.opponentName || '未知玩家',
    opponentTag: item.opponentPlayerTag || '',
    stars: Number(item.stars || 0),
    starText: formatStars(item.stars),
    destructionPercentage: Number(item.destructionPercentage || 0),
    destructionText: Number(item.destructionPercentage || 0) + '%',
    trophyValue: trophyValue,
    trophyChange: signed,
    trophyText: formatSigned(signed),
    trophyClass: signed > 0 ? 'positive' : (signed < 0 ? 'negative' : 'neutral'),
    timeMs: timeMs,
    timeText: formatBeijingTime(timeMs),
    battleTimestamp: item.battleTimestamp || ''
  };
}

function makeEmptyLegendSlot(index, side) {
  return {
    index: index,
    side: side,
    empty: true,
    opponentName: '待完成',
    opponentTag: '',
    stars: null,
    starText: '',
    destructionPercentage: null,
    destructionText: '—',
    trophyValue: 0,
    trophyChange: 0,
    trophyText: '0',
    trophyClass: 'neutral',
    timeMs: 0,
    timeText: ''
  };
}

function buildRankedReportFromLogs(logs, selectedDate, playerProcessed) {
  var scope = getReportScope(playerProcessed);
  var range = scope === 'legendDay' ? getLegendDayRange(selectedDate) : getRankedWeekRange(selectedDate);
  var battleLimit = scope === 'legendDay' ? 8 : getRankedWeeklyBattleLimit(playerProcessed && playerProcessed.leagueTierNumber);

  var reportLogs = (logs || [])
    .map(function(item) {
      var timeMs = getBattleTimeMs(item);
      return {
        raw: item,
        timeMs: timeMs,
        reportDate: getReportDateByBattleTime(timeMs, scope)
      };
    })
    .filter(function(entry) {
      if (!isRankedBattle(entry.raw, playerProcessed)) return false;
      if (!entry.timeMs) return false;
      return entry.reportDate === selectedDate;
    })
    .map(function(entry) {
      entry.raw._timeMs = entry.timeMs;
      return entry.raw;
    });

  var attacks = reportLogs
    .filter(function(item) { return item.attack === true; })
    .sort(function(a, b) { return (a._timeMs || 0) - (b._timeMs || 0); })
    .slice(0, battleLimit)
    .map(function(item, idx) { return normalizeReportBattle(item, idx + 1, 'attack', scope); });

  var defenses = reportLogs
    .filter(function(item) { return item.attack === false; })
    .sort(function(a, b) { return (a._timeMs || 0) - (b._timeMs || 0); })
    .slice(0, battleLimit)
    .map(function(item, idx) { return normalizeReportBattle(item, idx + 1, 'defense', scope); });

  var attackTotal = attacks.reduce(function(sum, item) { return sum + item.trophyValue; }, 0);
  var defenseTotal = defenses.reduce(function(sum, item) { return sum + item.trophyChange; }, 0);
  var netTotal = attackTotal + defenseTotal;

  var rows = [];
  rows.push({
    type: 'summary',
    index: 0,
    attack: { title: '进攻', subtitle: '总增杯', trophyText: formatSigned(attackTotal), trophyClass: 'positive' },
    defense: {
      title: '防守',
      subtitle: scope === 'rankedWeek' ? '总防守杯' : '总掉杯',
      trophyText: formatSigned(defenseTotal),
      trophyClass: defenseTotal > 0 ? 'positive' : (defenseTotal < 0 ? 'negative' : 'neutral')
    }
  });

  for (var i = 0; i < battleLimit; i++) {
    rows.push({
      type: 'battle',
      index: i + 1,
      attack: attacks[i] || makeEmptyLegendSlot(i + 1, 'attack'),
      defense: defenses[i] || makeEmptyLegendSlot(i + 1, 'defense')
    });
  }

  return {
    date: selectedDate,
    scope: scope,
    range: range,
    rows: rows,
    summary: {
      attackTotal: attackTotal,
      defenseTotal: defenseTotal,
      netTotal: netTotal,
      netText: formatSigned(netTotal),
      attackCount: attacks.length,
      defenseCount: defenses.length
    },
    emptyText: (attacks.length + defenses.length === 0)
      ? (scope === 'rankedWeek' ? '暂无当前联赛战斗日志' : '暂无该联赛日战斗日志')
      : ''
  };
}

// ===== 原有工具函数 =====

function normalizeTag(tag) {
  if (!tag) return '';
  var t = decodeURIComponent(String(tag)).trim();
  if (!t) return '';
  return t.indexOf('#') === 0 ? t : '#' + t;
}

function normalizeTagForKey(tag) {
  return String(tag || '').trim().toUpperCase().replace(/^#/, 'TAG_').replace(/[^A-Z0-9_-]/g, '_');
}

function getResourceAmount(list, name) {
  if (!Array.isArray(list)) return 0;
  var item = list.find(function(r) { return r.name === name; });
  return item ? (Number(item.amount) || 0) : 0;
}

function clampStars(value) {
  var n = Number(value || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, Math.floor(n)));
}

function makeStarsArray(stars) {
  return [0, 1, 2].map(function(i) {
    return { index: i, filled: i < stars };
  });
}

function normalizeBattleLogItem(item, index) {
  var stars = clampStars(item.stars);
  var destruction = Number(item.destructionPercentage || 0);
  var safeDestruction = Number.isFinite(destruction) ? destruction : 0;
  var gold = getResourceAmount(item.lootedResources, 'Gold');
  var elixir = getResourceAmount(item.lootedResources, 'Elixir');
  var darkElixir = getResourceAmount(item.lootedResources, 'DarkElixir');

  return {
    id: index,
    battleType: item.battleType || item.type || item.direction || '',
    battleTypeText: translateBattleType(item.battleType || item.type),
    attack: item.attack !== undefined ? !!item.attack : (item.type === 'attack' || item.battleType === 'attack' || item.direction === 'attack' || item.direction === 'offense'),
    directionText: (item.attack !== undefined ? !!item.attack : (item.type === 'attack' || item.battleType === 'attack' || item.direction === 'attack' || item.direction === 'offense')) ? '进攻' : '防守',
    directionClass: (item.attack !== undefined ? !!item.attack : (item.type === 'attack' || item.battleType === 'attack' || item.direction === 'attack' || item.direction === 'offense')) ? 'attack' : 'defense',
    armyShareCode: item.armyShareCode || '',
    armyDetails: parseArmyShareCode(item.armyShareCode || ''),
    opponentPlayerTag: item.opponentPlayerTag || '',
    stars: stars,
    starsArray: makeStarsArray(stars),
    starText: stars + '星',
    destructionPercentage: safeDestruction,
    destructionText: safeDestruction.toFixed(1),
    gold: gold, elixir: elixir, darkElixir: darkElixir,
    goldText: formatNumber(gold), elixirText: formatNumber(elixir), darkElixirText: formatNumber(darkElixir),
    availableGold: getResourceAmount(item.availableLoot, 'Gold'),
    availableElixir: getResourceAmount(item.availableLoot, 'Elixir'),
    availableDarkElixir: getResourceAmount(item.availableLoot, 'DarkElixir'),
    opponentName: item.opponentName || '未知玩家',
    opponentClanName: item.opponentClanName || '未知部落',
    opponentClanIcon: item.opponentClanIcon || '',
    battleTimestamp: item.battleTimestamp || '',
    timestamp: item.timestamp || 0,
    time: item.time || ''
  };
}

function normalizeLeagueHistoryItem(item) {
  return {
    leagueSeasonId: item.leagueSeasonId,
    seasonText: formatLeagueSeason(item.leagueSeasonId),
    leagueTrophies: Number(item.leagueTrophies) || 0,
    leagueTierId: item.leagueTierId,
    leagueTierName: translateLeagueTierId(item.leagueTierId),
    placement: Number(item.placement) || 0,
    attackWins: Number(item.attackWins) || 0, attackLosses: Number(item.attackLosses) || 0, attackStars: Number(item.attackStars) || 0,
    defenseWins: Number(item.defenseWins) || 0, defenseLosses: Number(item.defenseLosses) || 0, defenseStars: Number(item.defenseStars) || 0,
    maxBattles: Number(item.maxBattles) || 0
  };
}

function computeBattleSummary(rankedLogs) {
  if (!rankedLogs.length) return null;
  var attackCount = 0, defenseCount = 0, attackStars = 0, defenseStars = 0;
  var totalDestruction = 0, totalGold = 0, totalElixir = 0, totalDarkElixir = 0;
  rankedLogs.forEach(function(log) {
    if (log.attack) { attackCount++; attackStars += log.stars; }
    else { defenseCount++; defenseStars += log.stars; }
    totalDestruction += log.destructionPercentage;
    totalGold += log.gold; totalElixir += log.elixir; totalDarkElixir += log.darkElixir;
  });
  var avgDestruction = rankedLogs.length > 0 ? (totalDestruction / rankedLogs.length).toFixed(1) : '0.0';
  return {
    rankedCount: rankedLogs.length, attackCount: attackCount, defenseCount: defenseCount,
    attackStars: attackStars, defenseStars: defenseStars,
    avgDestruction: avgDestruction, avgDestructionText: avgDestruction,
    totalGold: totalGold, totalElixir: totalElixir, totalDarkElixir: totalDarkElixir,
    totalGoldText: formatNumber(totalGold), totalElixirText: formatNumber(totalElixir),
    totalDarkElixirText: formatNumber(totalDarkElixir)
  };
}

function computeHistorySummary(history) {
  if (!history.length) return null;
  var bestPlacement = Infinity, maxTrophies = 0;
  var totalAttackWins = 0, totalDefenseLosses = 0, totalDefenseStars = 0;
  history.forEach(function(h) {
    if (h.placement > 0 && h.placement < bestPlacement) bestPlacement = h.placement;
    if (h.leagueTrophies > maxTrophies) maxTrophies = h.leagueTrophies;
    totalAttackWins += h.attackWins; totalDefenseLosses += h.defenseLosses; totalDefenseStars += h.defenseStars;
  });
  return {
    seasonCount: history.length,
    bestPlacement: bestPlacement === Infinity ? 0 : bestPlacement,
    bestPlacementText: bestPlacement === Infinity ? '-' : String(bestPlacement),
    maxTrophies: maxTrophies, maxTrophiesText: formatNumber(maxTrophies),
    totalAttackWins: totalAttackWins, totalAttackWinsText: formatNumber(totalAttackWins),
    totalDefenseLosses: totalDefenseLosses, totalDefenseLossesText: formatNumber(totalDefenseLosses),
    totalDefenseStars: totalDefenseStars, totalDefenseStarsText: formatNumber(totalDefenseStars)
  };
}

// ===== Page =====

Page({
  data: {
    loading: true, error: null, playerTag: '',
    player: null, playerProcessed: null,
    activeTab: 'battlelog',
    tabs: [
      { key: 'battlelog', name: '联赛战况' },
      { key: 'logs', name: '对战日志' },
      { key: 'history', name: '赛季历史' },
      { key: 'verify', name: '账号验证' }
    ],
    battleLogs: [], rankedLogs: [], filteredLogs: [], battleSummary: null,
    rankBattleOverview: null, rankBattleLoading: false,
    directionFilter: 'attack', battleLoading: false, battleError: '',
    leagueHistory: [], historySummary: null, historyLoading: false, historyError: '',
    trendMode: 'season', seasonTrend: null, dailyTrend: null, activeTrend: null,
    tokenInput: '', verifyResult: null, verifying: false,
    // 排位联赛状况
    currentLegendDate: '',
    previousLegendDate: '',
    selectedLegendDate: '',
    legendDayMode: 'current',
    rankedReportScope: 'legendDay',
    legendDayTabs: [
      { key: 'current', label: '当前联赛日', active: true },
      { key: 'previous', label: '上一联赛日', active: false }
    ],
    legendDayRangeText: '',
    legendDailyRows: [],
    legendDailyEmptyText: '',
    legendDailySummary: {
      attackTotal: 0, defenseTotal: 0, netTotal: 0, netText: '0',
      attackCount: 0, defenseCount: 0
    }
  },

  _requestTag: '',

  onLoad: function(options) {
    var tag = normalizeTag(options && (options.tag || options.playerTag));
    if (tag) {
      this._requestTag = tag;
      this.setData({ playerTag: tag });
      this.initLegendDayDates();
      this.loadData({ tag: tag, forceRefresh: false });
      return;
    }
    this.resolveDefaultPlayerAndLoad();
  },

  resolveDefaultPlayerAndLoad: function() {
    if (this._requestTag) {
      this.initLegendDayDates();
      return this.loadData({ tag: this._requestTag, forceRefresh: false });
    }
    this.setData({ loading: true, error: '' });
    var self = this;
    var bindingDomain = require('../../../utils/cache/domains/binding');
    bindingDomain.getPlayers({ preferCache: true, backgroundRefresh: true }).then(function(res) {
      var players = res.data || [];
      var defaultPlayer = players.find(function(p) { return p.isDefault; }) || players[0];
      if (!defaultPlayer || !defaultPlayer.tag) {
        self.setData({ loading: false, error: '请先绑定游戏账号' });
        return;
      }
      var defaultTag = normalizeTag(defaultPlayer.tag);
      self._requestTag = defaultTag;
      self.setData({ playerTag: defaultTag });
      self.initLegendDayDates();
      self.loadData({ tag: defaultTag, forceRefresh: false });
    }).catch(function(err) {
      self.setData({ loading: false, error: err.message || '读取绑定账号失败' });
    });
  },

  onRetry: function() {
    this.initLegendDayDates();
    this.invalidateLegendReportCache();
    this.loadData({ tag: this._requestTag || this.data.playerTag, forceRefresh: true });
  },

  onShareAppMessage: function() {
    return { title: 'COC万能助手 - 排位赛详情', path: '/pages/index/index' };
  },

  onPullDownRefresh: function() {
    var self = this;
    this.invalidateLegendReportCache();
    this.setData({
      legendDailyRows: [],
      legendDailyEmptyText: '',
      legendDailySummary: {
        attackTotal: 0, defenseTotal: 0, netTotal: 0, netText: '0',
        attackCount: 0, defenseCount: 0
      }
    });
    this.loadData({ tag: this._requestTag || this.data.playerTag, forceRefresh: true }).finally(function() {
      wx.stopPullDownRefresh();
    });
  },

  // ===== 排位联赛周期初始化 =====

  initLegendDayDates: function(playerProcessed) {
    var scope = getReportScope(playerProcessed || this.data.playerProcessed);
    var current = scope === 'legendDay' ? getCurrentLegendDate() : getCurrentRankedWeekDate();
    var previous = scope === 'legendDay' ? addDays(current, -1) : addDays(current, -7);
    var mode = this.data.legendDayMode || 'current';
    if (scope !== 'legendDay') mode = 'current';
    var selected = mode === 'previous' ? previous : current;
    var tabs = scope === 'legendDay'
      ? [
        { key: 'current', label: '当前联赛日', active: mode !== 'previous' },
        { key: 'previous', label: '上一联赛日', active: mode === 'previous' }
      ]
      : [
        { key: 'current', label: '当前联赛', active: true }
      ];
    this.setData({
      rankedReportScope: scope,
      currentLegendDate: current,
      previousLegendDate: previous,
      selectedLegendDate: selected,
      legendDayMode: mode,
      legendDayTabs: tabs
    });
  },

  // ===== 数据加载 =====

  loadData: function(options) {
    var self = this;
    var requestTag = normalizeTag(options.tag || this.data.playerTag || this._requestTag);
    if (!requestTag) {
      this.resolveDefaultPlayerAndLoad();
      return Promise.resolve();
    }
    this._requestTag = requestTag;
    this.setData({ loading: true, error: '', playerTag: requestTag });

    return Promise.allSettled([
      this.loadPlayer(requestTag, { forceRefresh: !!options.forceRefresh }),
      this.loadBattleLog(requestTag, { forceRefresh: !!options.forceRefresh }),
      this.loadLeagueHistory(requestTag, { forceRefresh: !!options.forceRefresh })
    ]).then(function(results) {
      if (self._requestTag !== requestTag) return;
      var playerResult = results[0];
      var hasAnySuccess = results.some(function(r) { return r.status === 'fulfilled'; });
      var update = { loading: false, playerTag: requestTag };
      if (!hasAnySuccess) {
        update.error = '战绩数据读取失败，请稍后重试';
      } else if (playerResult.status === 'rejected') {
        update.error = '玩家数据获取失败，请稍后重试';
      }
      self.setData(update);
    }).catch(function(err) {
      if (self._requestTag !== requestTag) return;
      self.setData({ loading: false, error: err.message || '读取失败' });
    });
  },

  loadPlayer: function(playerTag, options) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    var forceRefresh = !!(options && options.forceRefresh);
    return cocDomain.getPlayerFull(requestTag, {
      preferCache: !forceRefresh, forceRefresh: forceRefresh, staleOnError: true
    }).then(function(res) {
      var result = res.data || {};
      var player = result.data || result.player || result;
      if (!player || !player.tag) {
        throw new Error('玩家数据为空');
      }
      var returnedTag = normalizeTag(player.tag || requestTag);
      if (returnedTag && returnedTag !== requestTag) {
        throw new Error('玩家缓存账号不匹配');
      }
      if (self._requestTag !== requestTag) return player;
      var processed = self.normalizePlayerData(player);
      self.setData({
        player: player, playerProcessed: processed, playerTag: requestTag,
        playerName: player.name || '未知',
        trophies: player.trophies || 0, bestTrophies: player.bestTrophies || 0,
        leagueName: player.league && player.league.name || '未排名',
        leagueIcon: player.league && player.league.iconUrls && (player.league.iconUrls.small || player.league.iconUrls.tiny) || ''
      }, function() {
        self.initLegendDayDates(processed);
        if (self._rankedLogs) {
          self.rebuildLegendDailyReport({ useCache: true });
        }
      });
      return player;
    });
  },

  loadBattleLog: function(playerTag, options) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    var forceRefresh = !!(options && options.forceRefresh);
    this.setData({ battleLoading: true, battleLogs: [], rankedLogs: [], filteredLogs: [] });

    return cocDomain.getPlayerBattleLog(requestTag, {
      preferCache: !forceRefresh, forceRefresh: forceRefresh, staleOnError: !forceRefresh
    }).then(function(res) {
      var result = res.data || {};
      var items = result.logs || result.data;
      if (items && !Array.isArray(items)) {
        items = items.logs || items.data || items.items;
      }
      if (!Array.isArray(items)) items = [];

      items = items.filter(function(item) {
        var log = item.rankData || item;
        var p = normalizeTag(log.playerTag || log.tag || item.playerTag || '');
        var attacker = normalizeTag(log.attackerTag || log.attackTag || '');
        var defender = normalizeTag(log.defenderTag || log.defenseTag || '');
        if (!p && !attacker && !defender) return true;
        var opponent = normalizeTag(log.opponentTag || log.opponentPlayerTag || '');
        return p === requestTag || attacker === requestTag || defender === requestTag || opponent === requestTag;
      }).map(function(item) {
        return item.rankData || item;
      });

      var playerProcessed = self.data.playerProcessed;
      var currentPlayerLeagueIcon = playerProcessed
        ? (playerProcessed.leagueTierIconUrl || playerProcessed.leagueIconUrl) : '';

      var logs = items.map(function(item, index) {
        var normalized = normalizeBattleLogItem(item, index);
        normalized.opponentLeagueIcon = currentPlayerLeagueIcon;
        return normalized;
      });

      var rankedLogs = logs.filter(function(item) {
        return isRankedBattle(item, playerProcessed);
      }).reverse();
      var battleSummary = computeBattleSummary(rankedLogs);

      if (self._requestTag !== requestTag) return;

      self._rankedLogs = rankedLogs;
      self._rawBattleLogs = items;

      self.setData({
        battleLogs: items,
        rankedLogs: rankedLogs,
        filteredLogs: self.applyDirectionFilter(rankedLogs, self.data.directionFilter),
        battleSummary: battleSummary, battleLoading: false, battleError: ''
      });

      // 构建排位联赛状况
      self.rebuildLegendDailyReport({ forceRefresh: forceRefresh });
    }).catch(function(err) {
      if (self._requestTag === requestTag) {
        self.setData({ battleLoading: false, battleError: '网络请求失败，无法读取近期战报' });
      }
      throw err;
    });
  },

  loadLeagueHistory: function(playerTag, options) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    var forceRefresh = !!(options && options.forceRefresh);
    this.setData({ historyLoading: true });

    return new Promise(function(resolve, reject) {
      callApi('cocApiService', { action: 'getPlayerLeagueHistory', playerTag: requestTag, forceRefresh: forceRefresh })
        .then(function(res) {
          var result = res.result || {};
          var items = result.data || result.history || result.items;
          if (items && !Array.isArray(items)) {
            items = items.data || items.history || items.items;
          }
          if (!Array.isArray(items)) items = [];
          var history = items.map(normalizeLeagueHistoryItem)
            .sort(function(a, b) { return Number(b.leagueSeasonId || 0) - Number(a.leagueSeasonId || 0); });
          var historySummary = computeHistorySummary(history);
          var seasonTrend = self.buildSeasonTrend(history);
          if (self._requestTag !== requestTag) { resolve(); return; }
          var nextMode = (self.data.dailyTrend && self.data.dailyTrend.points.length >= 2 && self.data.trendMode === 'daily') ? 'daily' : 'season';
          self.setData({
            leagueHistory: history, historySummary: historySummary,
            seasonTrend: seasonTrend,
            trendMode: nextMode,
            activeTrend: nextMode === 'daily' ? self.data.dailyTrend : seasonTrend,
            historyLoading: false, historyError: ''
          });
          self.loadDailySnapshots(requestTag);
          resolve();
        }, function(err) {
          if (self._requestTag === requestTag) {
            self.setData({ historyLoading: false, historyError: '网络请求失败，无法读取赛季历史' });
          }
          reject(err);
        });
    });
  },

  normalizePlayerData: function(player) {
    if (!player) return null;
    var leagueTier = player.leagueTier || {};
    var league = player.league || {};
    var tierId = Number(leagueTier.id) || 0;
    var tierNumber = getLeagueTierNumber(player);
    // 传奇1 = tierId 105000036 (传奇联赛 I)
    var isLegend1 = tierId === 105000036;
    var isRanked = tierNumber >= 1 && tierNumber <= 36;
    return Object.assign({}, player, {
      name: player.name || '未知', tag: player.tag || '',
      trophies: Number(player.trophies) || 0, trophiesText: formatNumber(player.trophies || 0),
      bestTrophies: Number(player.bestTrophies) || 0, bestTrophiesText: formatNumber(player.bestTrophies || 0),
      leagueNameText: translateLeagueName(league.name),
      leagueTierNameText: (leagueTier && leagueTier.id) ? translateLeagueTierId(leagueTier.id) : translateLeagueTierName(leagueTier.name),
      leagueIconUrl: iconService.getLeagueTierIcon(player),
      leagueTierIconUrl: iconService.getLeagueTierIcon(player),
      leagueTierId: tierId,
      leagueTierNumber: tierNumber,
      weeklyBattleLimit: getRankedWeeklyBattleLimit(tierNumber),
      isLegend1: isLegend1,
      isRanked: isRanked
    });
  },

  // ===== 排位联赛状况 =====

  rebuildLegendDailyReport: function(options) {
    var opts = options || {};
    var playerTag = this.data.playerTag || this._requestTag;
    var playerProcessed = this.data.playerProcessed;
    if (!playerProcessed || !playerProcessed.isRanked) return;
    var scope = getReportScope(playerProcessed);
    var selectedDate = getSelectedReportDate(scope, this.data.legendDayMode);
    var logs = this._rankedLogs || this.data.rankedLogs || [];

    if (!playerTag) return;

    var cacheKey = keys.legendDailyReport(playerTag, scope + ':' + selectedDate);

    // 优先读缓存
    if (!opts.forceRefresh) {
      var cached = cache.get(cacheKey);
      if (cached.hit && cached.data && cached.data.playerTag === normalizeTag(playerTag) && cached.data.date === selectedDate && cached.data.scope === scope) {
        this.applyLegendDailyReport(cached.data);
        return;
      }
    }

    // 从日志构建
    var report = buildRankedReportFromLogs(logs, selectedDate, playerProcessed);
    var data = {
      playerTag: normalizeTag(playerTag),
      date: selectedDate,
      scope: scope,
      builtAt: Date.now(),
      range: report.range,
      rows: report.rows,
      summary: report.summary,
      emptyText: report.emptyText
    };

    cache.set(cacheKey, data, getRankedReportTtl(scope, selectedDate));
    this.applyLegendDailyReport(data);
  },

  applyLegendDailyReport: function(report) {
    if (!report) return;
    this.setData({
      legendDayRangeText: (report.range && report.range.displayText) || '',
      legendDailyRows: report.rows || [],
      legendDailySummary: report.summary || this.data.legendDailySummary,
      legendDailyEmptyText: report.emptyText || ''
    });
  },

  invalidateLegendReportCache: function() {
    var playerTag = this.data.playerTag || this._requestTag;
    if (!playerTag) return;
    var dates = [this.data.currentLegendDate, this.data.previousLegendDate, this.data.selectedLegendDate];
    var seen = {};
    dates.forEach(function(date) {
      if (date && !seen[date]) {
        seen[date] = true;
        cache.remove(keys.legendDailyReport(playerTag, 'legendDay:' + date));
        cache.remove(keys.legendDailyReport(playerTag, 'rankedWeek:' + date));
        cache.remove(keys.legendDailyReport(playerTag, date));
      }
    });
  },

  switchLegendDay: function(e) {
    var self = this;
    var mode = e.currentTarget.dataset.mode;
    if (this.data.rankedReportScope !== 'legendDay' && mode === 'previous') return;
    var selectedDate = mode === 'previous'
      ? this.data.previousLegendDate
      : this.data.currentLegendDate;
    var tabs = this.data.rankedReportScope === 'legendDay'
      ? [
        { key: 'current', label: '当前联赛日', active: mode === 'current' },
        { key: 'previous', label: '上一联赛日', active: mode === 'previous' }
      ]
      : [
        { key: 'current', label: '当前联赛', active: true }
      ];
    this.setData({
      legendDayMode: mode,
      selectedLegendDate: selectedDate,
      legendDayTabs: tabs
    }, function() {
      self.rebuildLegendDailyReport({ useCache: true });
    });
  },

  // ===== 原有方法 =====

  switchTab: function(e) {
    var key = e.currentTarget.dataset.key || 'battlelog';
    this.setData({ activeTab: this.data.activeTab === key ? 'battlelog' : key });
  },

  loadRankBattleOverview: function(e) {
    var forceRefresh = false;
    if (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.force === 'true') {
      forceRefresh = true;
    }
    this.loadRankBattleOverviewAsync(forceRefresh);
  },

  loadRankBattleOverviewAsync: function(forceRefresh) {
    var self = this;
    var requestTag = this._requestTag || this.data.playerTag;
    return new Promise(function(resolve) {
      if (self.data.rankBattleLoading) { resolve(); return; }
      self.setData({ rankBattleLoading: true });
      if (forceRefresh) wx.showLoading({ title: '刷新战况...' });
      callApi('leagueBattleService', { action: 'getPlayerRankBattleOverview', playerTag: requestTag, forceRefresh: forceRefresh })
        .then(function(res) {
          if (forceRefresh) wx.hideLoading();
          if (self._requestTag !== requestTag) { resolve(); return; }
          if (res.result && res.result.ok && res.result.data) {
            self.setData({ rankBattleOverview: res.result.data });
            if (forceRefresh) wx.showToast({ title: '刷新成功', icon: 'success' });
          } else {
            if (forceRefresh) wx.showToast({ title: '刷新失败', icon: 'none' });
          }
          resolve();
        }, function() {
          if (forceRefresh) { wx.hideLoading(); wx.showToast({ title: '网络请求失败', icon: 'none' }); }
          resolve();
        })
        .finally(function() { self.setData({ rankBattleLoading: false }); });
    });
  },

  applyDirectionFilter: function(logs, filter) {
    var list = Array.isArray(logs) ? logs : [];
    if (filter === 'attack') return list.filter(function(log) { return log.attack; });
    if (filter === 'defense') return list.filter(function(log) { return !log.attack; });
    return list.slice();
  },

  filterDirection: function(e) {
    var filter = e.currentTarget.dataset.filter;
    this.setData({
      directionFilter: filter,
      filteredLogs: this.applyDirectionFilter(this._rankedLogs, filter)
    });
  },

  goOpponentDetail: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(tag) });
  },

  copyArmyCode: function(e) {
    var code = e.currentTarget.dataset.code;
    if (!code) { wx.showToast({ title: '无配兵代码', icon: 'none' }); return; }
    var link = 'https://link.clashofclans.com/cn?action=CopyArmy&army=' + code;
    wx.setClipboardData({ data: link, success: function() { haptics.success(); wx.showToast({ title: '配兵链接已复制', icon: 'success' }); } });
  },

  saveArmyToBook: function(e) {
    var ds = e.currentTarget.dataset || {};
    var code = ds.code;
    if (!code) { wx.showToast({ title: '无配兵代码', icon: 'none' }); return; }
    var key = 'coc_saved_armies_v1';
    var list = [];
    try {
      var stored = wx.getStorageSync(key);
      if (Array.isArray(stored)) list = stored;
    } catch (err) {
      list = [];
    }
    var exists = list.some(function(item) { return item && item.code === code; });
    if (exists) {
      wx.showToast({ title: '该配兵已在收藏库', icon: 'none' });
      return;
    }
    var opponent = ds.opponent || '未知对手';
    var stars = ds.stars !== undefined ? ds.stars : '';
    var dest = ds.destruction !== undefined ? ds.destruction : '';
    var isAtk = ds.attack === '1';
    var title = (isAtk ? '进攻配兵 · ' : '对手配兵 · ') + opponent;
    var sourceText = '排位战报 · ' + stars + '星 ' + dest + '%';
    var newEntry = {
      id: 'army_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      title: title.slice(0, 24),
      category: 'legend',
      code: code,
      note: '',
      sourceText: sourceText,
      createdAt: Date.now()
    };
    list.unshift(newEntry);
    try {
      wx.setStorageSync(key, list);
      require('../../../utils/toolboxSync').pushSaveArmy(newEntry);
      haptics.success();
      wx.showToast({ title: '已收藏到配兵库', icon: 'success' });
    } catch (err) {
      wx.showToast({ title: '收藏失败', icon: 'none' });
    }
  },

  copyTag: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({ data: tag, success: function() { wx.showToast({ title: '已复制标签', icon: 'success' }); } });
    }
  },

  buildTrendData: function(rawPoints, unitLabel) {
    if (!Array.isArray(rawPoints) || rawPoints.length < 2) return null;
    var values = rawPoints.map(function(p) { return Number(p.value) || 0; });
    var maxVal = Math.max.apply(null, values);
    var minVal = Math.min.apply(null, values);
    var span = Math.max(1, maxVal - minVal);
    var points = rawPoints.map(function(p, idx) {
      var v = Number(p.value) || 0;
      var pct = maxVal === minVal ? 68 : Math.round(22 + ((v - minVal) / span) * 74);
      return {
        key: p.key || ('pt_' + idx),
        label: p.label || '',
        value: v,
        valueText: formatNumber(v),
        heightPct: pct,
        isPeak: v === maxVal && maxVal > 0
      };
    });
    var delta = values[values.length - 1] - values[0];
    return {
      points: points,
      maxText: formatNumber(maxVal),
      minText: formatNumber(minVal),
      delta: delta,
      deltaText: (delta > 0 ? '+' : '') + formatNumber(delta),
      deltaClass: delta > 0 ? 'positive' : (delta < 0 ? 'negative' : 'neutral'),
      unitLabel: unitLabel || ''
    };
  },

  buildSeasonTrend: function(history) {
    if (!Array.isArray(history) || history.length < 2) return null;
    var recent = history.slice(0, 10).reverse();
    var pts = recent.map(function(h) {
      var raw = String(h.seasonText || h.leagueSeasonId || '');
      var shortLabel = raw.length >= 5 ? raw.slice(-5) : raw;
      return {
        key: String(h.leagueSeasonId || raw),
        label: shortLabel,
        value: Number(h.leagueTrophies) || 0
      };
    });
    return this.buildTrendData(pts, '赛季奖杯');
  },

  loadDailySnapshots: function(playerTag) {
    var self = this;
    var requestTag = normalizeTag(playerTag);
    if (!requestTag) return;
    callApi('accountService', { action: 'getPlayerSnapshots', playerTag: requestTag, days: 14 })
      .then(function(res) {
        if (self._requestTag !== requestTag) return;
        var r = res && res.result;
        if (!r || !r.ok || !Array.isArray(r.snapshots) || r.snapshots.length < 2) return;
        var pts = r.snapshots.slice(-10).map(function(s) {
          return {
            key: s.snapDate,
            label: String(s.snapDate || '').slice(5),
            value: Number(s.trophies) || 0
          };
        });
        var dailyTrend = self.buildTrendData(pts, '每日奖杯');
        if (!dailyTrend) return;
        var updates = { dailyTrend: dailyTrend };
        if (!self.data.seasonTrend || self.data.trendMode === 'daily') {
          updates.trendMode = 'daily';
          updates.activeTrend = dailyTrend;
        }
        self.setData(updates);
      }).catch(function() {});
  },

  switchTrendMode: function(e) {
    var mode = e.currentTarget.dataset.mode;
    if (!mode || mode === this.data.trendMode) return;
    var next = mode === 'daily' ? this.data.dailyTrend : this.data.seasonTrend;
    if (!next) return;
    haptics.tap();
    this.setData({ trendMode: mode, activeTrend: next });
  },

  onOpenRankedPoster: function() {
    var tag = this.data.playerTag || this._requestTag || '';
    wx.navigateTo({
      url: '/pages/toolbox/share-poster/index?mode=ranked&playerTag=' + encodeURIComponent(tag)
    });
  },

  formatNumber: formatNumber
});
