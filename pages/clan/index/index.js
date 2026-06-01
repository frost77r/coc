// utils
const { formatWarState, formatWarResult, formatCocTime, formatCocTimeShort, getCocTimeMs, formatDuration, getClanBadgeUrl, formatRole } = require('../../../utils/cocFormat');
const { DEFAULT_CLAN, SELECTED_CLAN_TAG } = require('../../../utils/storageKeys');
const cache = require('../../../utils/cache');
const { formatApiReason, formatLeagueGroupState, formatNumber, formatPercent, translateWarLeagueName } = require('../../../utils/cocI18n');

Page({
  data: {
    // 当前 tab
    activeTab: 'war', // war | league
    loadedOnce: false,

    // 部落
    clanTag: '',
    clanName: '',
    clanLevel: 0,
    clanBadgeUrl: '',
    warLeagueNameText: '',

    // 部落战
    warLoading: false,
    warError: '',
    currentWar: null,
    warMembers: [],
    warLog: [],
    warLogPrivate: false,
    warStats: null,
    warDisplay: null,

    // 倒计时
    warCountdownText: '',
    warCountdownLabel: '',
    warCountdownClass: '',
    warCountdownVisible: false,

    // 联赛
    leagueLoading: false,
    leagueError: '',
    leagueGroup: null,
    leagueRounds: [],
    leagueDisplay: null,
    leagueSummaryText: '',

    // 部落组上下文（联赛入口需要）
    currentGroupId: '',
    currentGroup: null,
    myGroupRole: '',
    groupLoading: false,
    groupError: '',

    // 联赛核心操作
    primaryLeagueActions: [
      { title: '开启联赛', iconText: '开', desc: '首领/副首领设置本月联赛', url: '/pages/league/setup/setup' },
      { title: '我要报名', iconText: '报', desc: '填写本期联赛报名信息', url: '/pages/league/signup/signup' }
    ],

    // 联赛次级工具
    secondaryLeagueActions: [
      { title: '报名名单', iconText: '名', desc: '查看已报名成员', url: '/pages/league/manage/signups' },
      { title: '分配人员', iconText: '阵', desc: '按联赛种类分配部落', url: '/pages/league/roster/roster', disabled: false, status: '' },
      { title: '战绩统计', iconText: '统', desc: '联赛数据汇总统计', url: '/pages/league/stats/stats', disabled: false, status: '' },
      { title: '联赛段位', iconText: '段', desc: '查看联赛段位信息', disabled: true, status: '即将上线' }
    ],

    // 折叠
    collapseWarLog: true,
    collapseWarMembers: true,
    collapseCwlClans: true,
    selectedRound: -1
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }

    const app = getApp();
    if (app.globalData.needReloadWar) {
      app.globalData.needReloadWar = false;
      this.setData({ loadedOnce: false });
      this.detectClan();
      // 加载部落组上下文
      this.resolveCurrentGroupForLeague();
      return;
    }
    if (this.data.loadedOnce && this.data.clanTag) {
      // 恢复倒计时
      if (this.data.activeTab === 'war' && this.data.warDisplay) {
        this.startWarCountdown();
      }
      // 每次 onShow 都刷新部落组上下文（缓存可能被其他页面修改）
      this.resolveCurrentGroupForLeague();
      return;
    }
    this.detectClan();
    // 加载部落组上下文（联赛入口需要 groupId）
    this.resolveCurrentGroupForLeague();
  },

  onHide() {
    this.stopWarCountdown();
  },

  onUnload() {
    this.stopWarCountdown();
  },

  detectClan() {
    let clanTag = wx.getStorageSync(SELECTED_CLAN_TAG) || '';
    if (!clanTag) {
      wx.cloud.callFunction({
        name: 'accountService',
        data: { action: 'listPlayers' },
        success: (res) => {
          if (res.result && res.result.ok) {
            const defaultTag = res.result.defaultPlayerTag;
            const player = (res.result.players || []).find(p => p.playerTag === defaultTag) || (res.result.players || [])[0];
            if (player && player.clanTag) {
              clanTag = player.clanTag;
              wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
              this.setData({ clanName: player.clanName || '' });
            }
          }
          if (clanTag) {
            this.setData({ clanTag });
            this.loadWarData();
          } else {
            this.setData({ warLoading: false, leagueLoading: false, warError: '请先在部落页绑定部落', leagueError: '请先在部落页绑定部落', loadedOnce: true });
          }
        },
        fail: () => {
          this.setData({ warLoading: false, leagueLoading: false, warError: '网络请求失败，请稍后重试', leagueError: '网络请求失败，请稍后重试', loadedOnce: true });
        }
      });
      return;
    }
    this.setData({ clanTag });
    this.loadWarData();
  },

  // 切换 tab
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
    if (tab === 'league' && !this.data.leagueGroup && !this.data.leagueLoading) {
      this.loadLeagueData();
    }
  },

  // 下拉刷新
  onPullDownRefresh() {
    if (this.data.activeTab === 'war') {
      this.loadWarData({ forceRefresh: true });
    } else {
      this.loadLeagueData({ forceRefresh: true });
    }
    setTimeout(() => wx.stopPullDownRefresh(), 1000);
  },

  // 刷新当前模块
  onRefresh() {
    if (this.data.activeTab === 'war') {
      this.loadWarData({ forceRefresh: true });
    } else {
      this.loadLeagueData({ forceRefresh: true });
    }
    wx.showToast({ title: '已刷新', icon: 'success' });
  },

  // 切换部落
  onSwitchClan() {
    const currentTag = this.data.clanTag;
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'listClans' },
      success: (res) => {
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: '获取部落列表失败', icon: 'none' });
          return;
        }
        const clans = res.result.clans || [];
        const candidates = clans.filter(c => c.clanTag !== currentTag);
        if (!candidates.length) {
          wx.showToast({ title: '当前暂无可切换部落', icon: 'none' });
          return;
        }
        wx.showActionSheet({
          itemList: candidates.map(c => {
            const name = c.clanName || '未命名部落';
            const tag = c.clanTag || '';
            const level = c.clanLevel ? ' · Lv' + c.clanLevel : '';
            return name + ' ' + tag + level;
          }),
          success: (sheetRes) => {
            const selected = candidates[sheetRes.tapIndex];
            this._setDefaultClan(selected);
          }
        });
      },
      fail: () => {
        wx.showToast({ title: '获取部落列表失败', icon: 'none' });
      }
    });
  },

  _setDefaultClan(clan) {
    const clanTag = clan.clanTag || clan.tag;
    wx.showLoading({ title: '切换中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'setDefaultClan', clanTag },
      success: (res) => {
        wx.hideLoading();
        if (!res.result || !res.result.ok) {
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        const app = getApp();
        app.globalData.needReloadClan = true;
        wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
        wx.setStorageSync(DEFAULT_CLAN, { clanTag: clan.clanTag, clanName: clan.clanName });
        this.setData({
          clanTag,
          clanName: clan.clanName || '',
          clanLevel: clan.clanLevel || 0,
          clanBadgeUrl: '',
          loadedOnce: false,
          currentWar: null,
          warMembers: [],
          warStats: null,
          warDisplay: null,
          warLog: [],
          warLogPrivate: false,
          leagueGroup: null,
          leagueDisplay: null,
          leagueRounds: [],
          leagueSummaryText: '',
          warLoading: true,
          leagueLoading: false,
          warError: '',
          leagueError: ''
        });
        this.loadWarData();
        wx.showToast({ title: '已切换部落', icon: 'success' });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      }
    });
  },

  // ===== 部落组上下文（联赛入口） =====

  resolveCurrentGroupForLeague() {
    const cachedGroupId = wx.getStorageSync('currentGroupId') || '';

    this.setData({ groupLoading: true, groupError: '' });
    wx.cloud.callFunction({
      name: 'groupService',
      data: { action: 'listMyGroups' },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok) {
          this.setData({ currentGroupId: '', currentGroup: null, myGroupRole: '', groupLoading: false, groupError: result.message || '读取部落组失败' });
          return;
        }

        const groups = result.groups || [];
        if (groups.length === 0) {
          this.setData({ currentGroupId: '', currentGroup: null, myGroupRole: '', groupLoading: false, groupError: '' });
          return;
        }

        // 优先使用缓存的 groupId，否则取第一个
        let target = null;
        if (cachedGroupId) {
          target = groups.find(g => (g.groupId || g._id) === cachedGroupId);
        }
        if (!target) target = groups[0];

        const gid = target.groupId || target._id;
        wx.setStorageSync('currentGroupId', gid);
        this.setData({
          currentGroupId: gid,
          currentGroup: target,
          myGroupRole: target.myRole || '',
          groupLoading: false,
          groupError: ''
        });
      },
      fail: () => {
        this.setData({ currentGroupId: '', currentGroup: null, myGroupRole: '', groupLoading: false, groupError: '读取部落组失败' });
      }
    });
  },

  buildLeagueUrl(url) {
    const groupId = this.data.currentGroupId || wx.getStorageSync('currentGroupId') || '';
    if (!groupId) return url;
    const sep = url.includes('?') ? '&' : '?';
    return url + sep + 'groupId=' + encodeURIComponent(groupId);
  },

  // ===== 部落战模块 =====

  calcWarStats(war) {
    if (!war || !war.clan || !war.clan.members) return null;

    const members = war.clan.members;
    const attacksPerMember = war.attacksPerMember || 1;
    const totalAttacks = members.length * attacksPerMember;
    let usedAttacks = 0;
    let attackStarsTotal = 0;
    let totalDestruction = 0;
    let threeStarCount = 0;

    members.forEach(m => {
      const attacks = m.attacks || [];
      usedAttacks += attacks.length;
      attacks.forEach(a => {
        attackStarsTotal += a.stars || 0;
        totalDestruction += a.destructionPercentage || 0;
        if (a.stars === 3) threeStarCount++;
      });
    });

    return {
      memberCount: members.length,
      attacksPerMember,
      totalAttacks,
      usedAttacks,
      remainingAttacks: Math.max(0, totalAttacks - usedAttacks),
      missingAttacks: Math.max(0, totalAttacks - usedAttacks),

      // 官方口径（和蓝色对战卡一致）
      officialStars: (war.clan && war.clan.stars) || 0,
      officialDestruction: (war.clan && war.clan.destructionPercentage) || 0,
      officialDestructionText: formatPercent((war.clan && war.clan.destructionPercentage) || 0),
      officialAttacks: (war.clan && war.clan.attacks) || usedAttacks,

      // 进攻效率口径
      attackStarsTotal,
      threeStarCount,
      avgAttackDestruction: usedAttacks > 0 ? (totalDestruction / usedAttacks).toFixed(1) : '0.0',
      avgAttackDestructionText: usedAttacks > 0 ? (totalDestruction / usedAttacks).toFixed(1) + '%' : '0.0%'
    };
  },

  normalizeWarData(war) {
    if (!war) return null;
    const ts = war.teamSize || 0;
    const liveMap = { inWar: '进行中', preparation: '准备中', warEnded: '已结束', ended: '已结束', notInWar: '未开战' };
    const startTimeText = formatCocTime(war.startTime);
    const endTimeText = formatCocTime(war.endTime);
    const startTimeShortText = formatCocTimeShort(war.startTime);
    const endTimeShortText = formatCocTimeShort(war.endTime);

    let countdownTargetMs = 0;
    let countdownLabel = '';
    let countdownClass = '';

    if (war.state === 'preparation') {
      countdownTargetMs = getCocTimeMs(war.startTime);
      countdownLabel = '开战倒计时';
      countdownClass = 'prepare';
    } else if (war.state === 'inWar') {
      countdownTargetMs = getCocTimeMs(war.endTime);
      countdownLabel = '结束倒计时';
      countdownClass = 'battle';
    }

    return {
      ...war,
      stateText: formatWarState(war.state),
      teamSize: ts,
      teamSizeText: ts + 'v' + ts,
      liveText: liveMap[war.state] || '进行中',
      startTimeText,
      endTimeText,
      startTimeShortText,
      endTimeShortText,
      countdownTargetMs,
      countdownLabel,
      countdownClass,
      hasCountdown: !!countdownTargetMs,
      clan: war.clan ? {
        ...war.clan,
        badgeUrl: getClanBadgeUrl(war.clan),
        destructionPercentageText: formatPercent(war.clan.destructionPercentage)
      } : null,
      opponent: war.opponent ? {
        ...war.opponent,
        badgeUrl: getClanBadgeUrl(war.opponent),
        destructionPercentageText: formatPercent(war.opponent.destructionPercentage)
      } : null
    };
  },

  _shortTime(full) {
    if (!full) return '';
    // "2026/05/27 14:08:31" -> "05-27 14:08"
    const m = full.match(/(\d{4})[\/-](\d{2})[\/-](\d{2})\s+(\d{2}:\d{2})/);
    if (m) return m[2] + '-' + m[3] + ' ' + m[4];
    return full;
  },

  normalizeWarLog(log) {
    if (!log || !Array.isArray(log)) return [];
    return log.map(item => {
      const ts = item.teamSize || 0;
      const resultClass = item.result === 'win' ? 'result-win' : (item.result === 'lose' || item.result === 'lost') ? 'result-lose' : 'result-tie';
      const endTimeText = formatCocTime(item.endTime);
      return {
        ...item,
        resultText: formatWarResult(item.result),
        resultClass,
        teamSizeText: ts + 'v' + ts,
        endTimeText,
        endTimeShortText: this._shortTime(endTimeText),
        opponentName: (item.opponent && item.opponent.name) || '未知',
        scoreText: ((item.clan && item.clan.stars) || 0) + ' - ' + ((item.opponent && item.opponent.stars) || 0),
        destructionText: ((item.clan && item.clan.destructionPercentage) || 0) + '% - ' + ((item.opponent && item.opponent.destructionPercentage) || 0) + '%',
        clan: item.clan ? { ...item.clan, badgeUrl: getClanBadgeUrl(item.clan) } : null,
        opponent: item.opponent ? { ...item.opponent, badgeUrl: getClanBadgeUrl(item.opponent) } : null
      };
    });
  },

  // ========== 倒计时 ==========

  startWarCountdown() {
    this.stopWarCountdown();

    const display = this.data.warDisplay;
    if (!display || !display.countdownTargetMs) {
      this.setData({
        warCountdownVisible: false,
        warCountdownText: '',
        warCountdownLabel: '',
        warCountdownClass: ''
      });
      return;
    }

    const update = () => {
      const left = display.countdownTargetMs - Date.now();

      if (left <= 0) {
        this.setData({
          warCountdownVisible: true,
          warCountdownText: '00:00:00',
          warCountdownLabel: display.countdownLabel,
          warCountdownClass: display.countdownClass
        });
        this.stopWarCountdown();
        // 到点后刷新数据
        setTimeout(() => {
          if (this.data.activeTab === 'war' && this.data.clanTag) {
            this.loadWarData({ forceRefresh: true });
          }
        }, 1000);
        return;
      }

      this.setData({
        warCountdownVisible: true,
        warCountdownText: formatDuration(left),
        warCountdownLabel: display.countdownLabel,
        warCountdownClass: display.countdownClass
      });
    };

    update();
    this._warCountdownTimer = setInterval(update, 1000);
  },

  stopWarCountdown() {
    if (this._warCountdownTimer) {
      clearInterval(this._warCountdownTimer);
      this._warCountdownTimer = null;
    }
  },

  normalizeWarMembers(war) {
    if (!war || !war.clan || !Array.isArray(war.clan.members)) return [];
    const maxAttackCount = war.attacksPerMember || 2;
    const opponentMembers = (war.opponent && war.opponent.members) || [];
    const opponentMap = {};
    opponentMembers.forEach(o => { opponentMap[o.tag] = o; });

    return war.clan.members
      .map(m => {
        const attacks = m.attacks || [];
        const attackCount = attacks.length;
        let bestStars = 0;
        let bestDestruction = 0;
        attacks.forEach(a => {
          if ((a.stars || 0) > bestStars) bestStars = a.stars || 0;
          if ((a.destructionPercentage || 0) > bestDestruction) bestDestruction = a.destructionPercentage || 0;
        });

        const sorted = attacks.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
        const attackDetails = sorted.map((a, index) => {
          const defender = opponentMap[a.defenderTag] || {};
          const s = a.stars || 0;
          const starsArray = [0, 1, 2].map(i => ({ lit: i < s }));
          return {
            index: index + 1,
            attackerTag: a.attackerTag,
            defenderTag: a.defenderTag,
            defenderName: defender.name || a.defenderTag || '未知目标',
            defenderMapPosition: defender.mapPosition || '',
            stars: s,
            starsArray,
            destructionPercentage: a.destructionPercentage || 0,
            destructionText: (a.destructionPercentage || 0) + '%',
            duration: a.duration || 0,
            durationText: a.duration ? a.duration + '秒' : ''
          };
        });

        const missed = attackCount < maxAttackCount;
        return {
          ...m,
          attackCount,
          maxAttackCount,
          attackText: attackCount + '/' + maxAttackCount,
          attackDetails,
          noAttackText: attackCount === 0 ? '暂无进攻记录' : '',
          bestStars,
          bestStarClass: 'star-' + bestStars,
          bestDestruction,
          bestDestructionText: bestDestruction + '%',
          missed,
          missedText: missed ? '未打满' : '已打满',
          statusClass: missed ? 'member-warning' : 'member-ok'
        };
      })
      .sort((a, b) => (a.mapPosition || 999) - (b.mapPosition || 999));
  },

  loadWarData(options = {}) {
    const { forceRefresh = false } = options;
    const clanTag = this.data.clanTag;
    if (!clanTag) return;

    this.setData({ warLoading: true, warError: '' });

    const warCacheKey = cache.makeCurrentWarKey(clanTag);
    if (!forceRefresh) {
      const warCached = cache.getCache(warCacheKey);
      if (warCached.hit && !warCached.expired) {
        const war = warCached.data;
        const warStats = this.calcWarStats(war);
        const warDisplay = this.normalizeWarData(war);
        const warLeagueNameText = (war.clan && war.clan.warLeague) ? translateWarLeagueName(war.clan.warLeague.name) : '';
        const clanName = (war.clan && war.clan.name) || this.data.clanName || '';
        const clanLevel = (war.clan && war.clan.clanLevel) || this.data.clanLevel || 0;
        const clanBadgeUrl = (war.clan) ? getClanBadgeUrl(war.clan) : this.data.clanBadgeUrl || '';
        this.setData({ currentWar: war, warMembers: this.normalizeWarMembers(war), warStats, warDisplay, warLoading: false, loadedOnce: true, warLeagueNameText, clanName, clanLevel, clanBadgeUrl }, () => {
          this.startWarCountdown();
        });
        this._loadWarLog(clanTag, forceRefresh);
        return;
      }
    }

    this._fetchCurrentWar(clanTag, warCacheKey);
    this._loadWarLog(clanTag, forceRefresh);
  },

  _fetchCurrentWar(clanTag, cacheKey) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCurrentWar', tag: clanTag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const war = res.result.data;
          const warStats = this.calcWarStats(war);
          const warDisplay = this.normalizeWarData(war);
          cache.setCache(cacheKey, war);
          const warLeagueNameText = (war.clan && war.clan.warLeague) ? translateWarLeagueName(war.clan.warLeague.name) : '';
          const clanName = (war.clan && war.clan.name) || this.data.clanName || '';
          const clanLevel = (war.clan && war.clan.clanLevel) || this.data.clanLevel || 0;
          const clanBadgeUrl = (war.clan) ? getClanBadgeUrl(war.clan) : this.data.clanBadgeUrl || '';
          this.setData({ currentWar: war, warMembers: this.normalizeWarMembers(war), warStats, warDisplay, warLoading: false, loadedOnce: true, warLeagueNameText, clanName, clanLevel, clanBadgeUrl }, () => {
            this.startWarCountdown();
          });
        } else {
          const reason = res.result && res.result.reason;
          const msg = formatApiReason(reason) || (res.result && res.result.message) || '获取部落战失败';
          this.setData({ warError: msg, warLoading: false, loadedOnce: true });
        }
      },
      fail: () => {
        this.setData({ warError: '网络请求失败，请稍后重试', warLoading: false, loadedOnce: true });
      }
    });
  },

  _loadWarLog(clanTag, forceRefresh) {
    const warLogCacheKey = cache.makeWarLogKey(clanTag);
    this.setData({ warLogPrivate: false });
    if (!forceRefresh) {
      const cached = cache.getCache(warLogCacheKey);
      if (cached.hit && !cached.expired) {
        this.setData({ warLog: this.normalizeWarLog(cached.data) });
        return;
      }
    }

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getWarLog', tag: clanTag, limit: 10 },
      success: (res) => {
        if (res.result && res.result.ok) {
          const log = res.result.data.items || [];
          cache.setCache(warLogCacheKey, log);
          this.setData({ warLog: this.normalizeWarLog(log) });
        } else if (res.result && res.result.reason === 'accessDenied.privateWarLog') {
          this.setData({ warLog: [], warLogPrivate: true });
        }
      },
      fail: () => {}
    });
  },

  // ===== 部落联赛模块 =====

  loadLeagueData(options = {}) {
    const { forceRefresh = false } = options;
    const clanTag = this.data.clanTag;
    if (!clanTag) return;

    this.setData({ leagueLoading: true, leagueError: '' });

    const cwlCacheKey = cache.makeLeagueGroupKey(clanTag);
    if (!forceRefresh) {
      const cached = cache.getCache(cwlCacheKey);
      if (cached.hit && !cached.expired) {
        const group = cached.data;
        const leagueDisplay = this.normalizeLeagueGroup(group);
        const leagueSummaryText = this._buildLeagueSummary(group, leagueDisplay);
        this.setData({ leagueGroup: group, leagueDisplay, leagueSummaryText, leagueLoading: false });
        this.parseRounds(group);
        return;
      }
    }

    this._fetchLeagueGroup(clanTag, cwlCacheKey);
  },

  _fetchLeagueGroup(clanTag, cacheKey) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getLeagueGroup', tag: clanTag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const group = res.result.data;
          const leagueDisplay = this.normalizeLeagueGroup(group);
          const leagueSummaryText = this._buildLeagueSummary(group, leagueDisplay);
          cache.setCache(cacheKey, group);
          this.setData({ leagueGroup: group, leagueDisplay, leagueSummaryText, leagueLoading: false });
          this.parseRounds(group);
        } else {
          const reason = res.result && res.result.reason;
          const msg = formatApiReason(reason) || (res.result && res.result.message) || '获取部落联赛失败';
          this.setData({ leagueError: msg, leagueLoading: false });
        }
      },
      fail: () => {
        this.setData({ leagueError: '网络请求失败，请稍后重试', leagueLoading: false });
      }
    });
  },

  normalizeLeagueGroup(group) {
    if (!group) return null;
    return {
      ...group,
      stateText: formatLeagueGroupState(group.state),
      season: group.season || '',
      clanCount: (group.clans || []).length,
      roundCount: (group.rounds || []).length,
      clans: (group.clans || []).map(c => ({
        ...c,
        badgeUrl: getClanBadgeUrl(c)
      }))
    };
  },

  _buildLeagueSummary(group, display) {
    if (!group || !display) return '';
    const parts = [];
    if (display.season) parts.push(display.season);
    if (display.clanCount) parts.push(display.clanCount + ' 个部落');
    if (display.roundCount) parts.push(display.roundCount + ' 轮');
    return parts.join(' · ');
  },

  parseRounds(group) {
    if (!group || !group.rounds) {
      this.setData({ leagueRounds: [] });
      return;
    }

    const rounds = group.rounds.map((round, idx) => ({
      roundIndex: idx,
      roundName: '第 ' + (idx + 1) + ' 轮',
      warTags: round.warTags || [],
      validWarTags: (round.warTags || []).filter(t => t && t !== '#0'),
      wars: []
    }));

    this.setData({ leagueRounds: rounds });
  },

  onExpandRound(e) {
    const idx = e.currentTarget.dataset.index;
    if (this.data.selectedRound === idx) {
      this.setData({ selectedRound: -1 });
      return;
    }

    this.setData({ selectedRound: idx });
    const round = this.data.leagueRounds[idx];
    if (!round || round.wars.length > 0) return;

    const warTags = round.validWarTags;
    if (warTags.length === 0) return;

    const wars = [];
    let loaded = 0;

    warTags.forEach((warTag, warIdx) => {
      const warCacheKey = cache.makeLeagueWarKey(warTag);
      const cached = cache.getCache(warCacheKey);
      if (cached.hit && !cached.expired) {
        wars[warIdx] = this.normalizeLeagueWar(cached.data);
        loaded++;
        if (loaded >= warTags.length) this._updateRoundWars(idx, wars);
      } else {
        wx.cloud.callFunction({
          name: 'cocApiService',
          data: { action: 'getLeagueWar', warTag },
          success: (res) => {
            if (res.result && res.result.ok) {
              cache.setCache(warCacheKey, res.result.data);
              wars[warIdx] = this.normalizeLeagueWar(res.result.data);
            } else {
              wars[warIdx] = { error: formatApiReason(res.result && res.result.reason) || '加载失败' };
            }
            loaded++;
            if (loaded >= warTags.length) this._updateRoundWars(idx, wars);
          },
          fail: () => {
            wars[warIdx] = { error: '网络请求失败' };
            loaded++;
            if (loaded >= warTags.length) this._updateRoundWars(idx, wars);
          }
        });
      }
    });
  },

  _updateRoundWars(roundIdx, wars) {
    const updatedRounds = [...this.data.leagueRounds];
    updatedRounds[roundIdx] = { ...updatedRounds[roundIdx], wars };
    this.setData({ leagueRounds: updatedRounds });
  },

  normalizeLeagueWar(war) {
    if (!war) return null;
    if (war.error) return war;

    const clanMembers = (war.clan && war.clan.members) || [];
    const opponentMembers = (war.opponent && war.opponent.members) || [];

    const attacksPerMember = war.attacksPerMember || 1;
    let clanMissing = 0;
    clanMembers.forEach(m => {
      if (!m.attacks || m.attacks.length < attacksPerMember) clanMissing++;
    });

    return {
      ...war,
      stateText: formatWarState(war.state),
      teamSize: war.teamSize || 0,
      clan: war.clan ? { ...war.clan, badgeUrl: getClanBadgeUrl(war.clan) } : null,
      opponent: war.opponent ? { ...war.opponent, badgeUrl: getClanBadgeUrl(war.opponent) } : null,
      clanMissing,
      clanMembers: clanMembers.map(m => ({
        ...m,
        attackCount: (m.attacks || []).length,
        bestStars: Math.max(0, ...(m.attacks || []).map(a => a.stars || 0)),
        missed: !m.attacks || m.attacks.length === 0
      }))
    };
  },

  // 联赛功能按钮点击
  onLeagueActionTap(e) {
    const { url, disabled } = e.currentTarget.dataset;
    if (disabled) {
      wx.showToast({ title: '即将上线', icon: 'none' });
      return;
    }
    if (!url) return;

    const groupId = this.data.currentGroupId || wx.getStorageSync('currentGroupId') || '';

    // 开启联赛：需要 groupId + 权限检查
    if (url === '/pages/league/setup/setup') {
      if (!groupId) {
        wx.showModal({
          title: '需要部落组',
          content: '请先创建或加入部落组，再开启联赛报名。',
          confirmText: '去部落组',
          success: (res) => {
            if (res.confirm) {
              wx.navigateTo({ url: '/pages/group/index/index' });
            }
          }
        });
        return;
      }

      wx.cloud.callFunction({
        name: 'leagueService',
        data: {
          action: 'getLeagueSetupStatus',
          groupId
        },
        success: (res) => {
          if (res.result && res.result.ok && res.result.canManage) {
            wx.navigateTo({ url: this.buildLeagueUrl(url) });
          } else {
            wx.showToast({
              title: (res.result && res.result.message) || '仅首领/副手可用',
              icon: 'none'
            });
          }
        },
        fail: () => {
          wx.showToast({ title: '权限检查失败', icon: 'none' });
        }
      });
      return;
    }

    // 我要报名：只要有 groupId 就跳转，不需要权限检查
    if (url === '/pages/league/signup/signup') {
      if (!groupId) {
        wx.showModal({
          title: '需要部落组',
          content: '请先创建或加入部落组，再报名联赛。',
          confirmText: '去部落组',
          success: (res) => {
            if (res.confirm) {
              wx.navigateTo({ url: '/pages/group/index/index' });
            }
          }
        });
        return;
      }
      wx.navigateTo({ url: this.buildLeagueUrl(url) });
      return;
    }

    // 其他联赛页面（报名名单、分配人员、战绩统计）：带 groupId 跳转
    wx.navigateTo({ url: this.buildLeagueUrl(url) });
  },

  // 折叠
  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  }
});
