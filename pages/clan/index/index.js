// utils
const { formatWarState, formatWarResult, formatCocTime, getClanBadgeUrl, formatRole } = require('../../../utils/cocFormat');
const { SELECTED_CLAN_TAG } = require('../../../utils/storageKeys');
const cache = require('../../../utils/cache');

Page({
  data: {
    // 当前 tab
    activeTab: 'war', // war | cwl

    // 部落
    clanTag: '',
    clanName: '',

    // 部落战
    warLoading: true,
    warError: null,
    currentWar: null,
    warLog: [],
    warStats: null,
    warUpdatedAt: '',
    warCacheAge: '',
    warDataSource: '',
    warLogUpdatedAt: '',
    warLogCacheAge: '',
    warLogDataSource: '',

    // 联赛
    cwlLoading: true,
    cwlError: null,
    leagueGroup: null,
    leagueRounds: [],
    cwlUpdatedAt: '',
    cwlCacheAge: '',
    cwlDataSource: '',

    // 折叠
    collapseWarLog: true,
    collapseWarMembers: true,
    collapseCwlClans: true,
    selectedRound: -1,

    // JSON
    collapseRawJson: true,
    rawJsonWar: '',
    rawJsonWarLog: '',
    rawJsonCwl: ''
  },

  onShow() {
    this.detectClan();
  },

  detectClan() {
    let clanTag = wx.getStorageSync(SELECTED_CLAN_TAG) || '';
    if (!clanTag) {
      // 尝试从 accountService 获取默认玩家的 clanTag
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
            }
          }
          if (clanTag) {
            this.setData({ clanTag });
            this.loadWarData();
            this.loadCwlData();
          } else {
            this.setData({ warLoading: false, cwlLoading: false, warError: '请先在部落页绑定部落', cwlError: '请先在部落页绑定部落' });
          }
        },
        fail: () => {
          this.setData({ warLoading: false, cwlLoading: false, warError: '请先在部落页绑定部落', cwlError: '请先在部落页绑定部落' });
        }
      });
      return;
    }
    this.setData({ clanTag });
    this.loadWarData();
    this.loadCwlData();
  },

  // 切换 tab
  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ activeTab: tab });
  },

  // 刷新当前模块
  onRefresh() {
    if (this.data.activeTab === 'war') {
      this.loadWarData({ forceRefresh: true });
    } else {
      this.loadCwlData({ forceRefresh: true });
    }
  },

  // 计算部落战统计
  calcWarStats(war) {
    if (!war || !war.clan || !war.clan.members) return null;

    const members = war.clan.members;
    const attacksPerMember = war.attacksPerMember || 1;
    const totalAttacks = members.length * attacksPerMember;
    let usedAttacks = 0;
    let totalStars = 0;
    let totalDestruction = 0;

    members.forEach(m => {
      const attacks = m.attacks || [];
      usedAttacks += attacks.length;
      attacks.forEach(a => {
        totalStars += a.stars || 0;
        totalDestruction += a.destructionPercentage || 0;
      });
    });

    return {
      memberCount: members.length,
      attacksPerMember,
      totalAttacks,
      usedAttacks,
      missingAttacks: totalAttacks - usedAttacks,
      totalStars,
      avgDestruction: usedAttacks > 0 ? (totalDestruction / usedAttacks).toFixed(1) : '0.0'
    };
  },

  // 加载部落战
  loadWarData(options = {}) {
    const { forceRefresh = false } = options;
    const clanTag = this.data.clanTag;
    if (!clanTag) return;

    this.setData({ warLoading: true, warError: null, warStats: null });

    // getCurrentWar（带缓存）
    const warCacheKey = cache.makeCurrentWarKey(clanTag);
    if (!forceRefresh) {
      const warCached = cache.getCache(warCacheKey);
      if (warCached.hit && !warCached.expired) {
        const war = warCached.data;
        const jsonPreview = JSON.stringify(war, null, 2);
        const warStats = this.calcWarStats(war);
        this.setData({
          currentWar: war,
          warStats,
          warUpdatedAt: cache.formatCacheTime(warCached.savedAt),
          warCacheAge: cache.formatAge(warCached.ageMs),
          warDataSource: 'cache',
          rawJsonWar: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview,
          warLoading: false
        });
      } else {
        this._fetchCurrentWar(clanTag, warCacheKey);
      }
    } else {
      this._fetchCurrentWar(clanTag, warCacheKey);
    }

    // getWarLog（带缓存）
    const warLogCacheKey = cache.makeWarLogKey(clanTag);
    if (!forceRefresh) {
      const warLogCached = cache.getCache(warLogCacheKey);
      if (warLogCached.hit && !warLogCached.expired) {
        const log = warLogCached.data;
        const jsonPreview = JSON.stringify(log, null, 2);
        this.setData({
          warLog: log,
          warLogUpdatedAt: cache.formatCacheTime(warLogCached.savedAt),
          warLogCacheAge: cache.formatAge(warLogCached.ageMs),
          warLogDataSource: 'cache',
          rawJsonWarLog: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
        });
      } else {
        this._fetchWarLog(clanTag, warLogCacheKey);
      }
    } else {
      this._fetchWarLog(clanTag, warLogCacheKey);
    }
  },

  _fetchCurrentWar(clanTag, cacheKey) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCurrentWar', tag: clanTag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const war = res.result.data;
          const jsonPreview = JSON.stringify(war, null, 2);
          const warStats = this.calcWarStats(war);
          cache.setCache(cacheKey, war);
          this.setData({
            currentWar: war,
            warStats,
            warUpdatedAt: cache.formatCacheTime(Date.now()),
            warCacheAge: '刚刚',
            warDataSource: 'network',
            rawJsonWar: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview,
            warLoading: false
          });
        } else {
          const msg = (res.result && res.result.message) || '获取部落战失败';
          this.setData({ warError: msg, warLoading: false });
        }
      },
      fail: () => {
        this.setData({ warError: '网络请求失败', warLoading: false });
      }
    });
  },

  _fetchWarLog(clanTag, cacheKey) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getWarLog', tag: clanTag, limit: 10 },
      success: (res) => {
        if (res.result && res.result.ok) {
          const log = res.result.data.items || [];
          const jsonPreview = JSON.stringify(log, null, 2);
          cache.setCache(cacheKey, log);
          this.setData({
            warLog: log,
            warLogUpdatedAt: cache.formatCacheTime(Date.now()),
            warLogCacheAge: '刚刚',
            warLogDataSource: 'network',
            rawJsonWarLog: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview
          });
        } else if (res.result && res.result.reason === 'accessDenied.privateWarLog') {
          this.setData({ warLog: [] });
        }
      },
      fail: () => {}
    });
  },

  // 加载联赛
  loadCwlData(options = {}) {
    const { forceRefresh = false } = options;
    const clanTag = this.data.clanTag;
    if (!clanTag) return;

    this.setData({ cwlLoading: true, cwlError: null });

    // getLeagueGroup（带缓存）
    const cwlCacheKey = cache.makeLeagueGroupKey(clanTag);
    if (!forceRefresh) {
      const cwlCached = cache.getCache(cwlCacheKey);
      if (cwlCached.hit && !cwlCached.expired) {
        const group = cwlCached.data;
        const jsonPreview = JSON.stringify(group, null, 2);
        this.setData({
          leagueGroup: group,
          cwlUpdatedAt: cache.formatCacheTime(cwlCached.savedAt),
          cwlCacheAge: cache.formatAge(cwlCached.ageMs),
          cwlDataSource: 'cache',
          rawJsonCwl: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview,
          cwlLoading: false
        });
        this.parseRounds(group);
      } else {
        this._fetchLeagueGroup(clanTag, cwlCacheKey);
      }
    } else {
      this._fetchLeagueGroup(clanTag, cwlCacheKey);
    }
  },

  _fetchLeagueGroup(clanTag, cacheKey) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getLeagueGroup', tag: clanTag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const group = res.result.data;
          const jsonPreview = JSON.stringify(group, null, 2);
          cache.setCache(cacheKey, group);
          this.setData({
            leagueGroup: group,
            cwlUpdatedAt: cache.formatCacheTime(Date.now()),
            cwlCacheAge: '刚刚',
            cwlDataSource: 'network',
            rawJsonCwl: jsonPreview.length > 5000 ? jsonPreview.substring(0, 5000) + '\n...(截断)' : jsonPreview,
            cwlLoading: false
          });
          this.parseRounds(group);
        } else {
          const msg = (res.result && res.result.message) || '获取联赛失败';
          this.setData({ cwlError: msg, cwlLoading: false });
        }
      },
      fail: () => {
        this.setData({ cwlError: '网络请求失败', cwlLoading: false });
      }
    });
  },

  // 解析 CWL rounds
  parseRounds(group) {
    if (!group || !group.rounds) {
      this.setData({ leagueRounds: [] });
      return;
    }

    const rounds = group.rounds.map((round, idx) => ({
      roundIndex: idx,
      roundName: '第 ' + (idx + 1) + ' 轮',
      warTags: round.warTags || [],
      wars: [] // 按需加载
    }));

    this.setData({ leagueRounds: rounds });
  },

  // 展开某一轮，加载 war 详情（带缓存）
  onExpandRound(e) {
    const idx = e.currentTarget.dataset.index;
    if (this.data.selectedRound === idx) {
      this.setData({ selectedRound: -1 });
      return;
    }

    this.setData({ selectedRound: idx });
    const round = this.data.leagueRounds[idx];
    if (!round || round.wars.length > 0) return; // 已加载

    // 加载每场 war
    const warTags = round.warTags.filter(t => t && t !== '#0');
    if (warTags.length === 0) return;

    const wars = [];
    let loaded = 0;

    warTags.forEach((warTag, warIdx) => {
      // 尝试从缓存读取
      const warCacheKey = cache.makeLeagueWarKey(warTag);
      const cached = cache.getCache(warCacheKey);
      if (cached.hit && !cached.expired) {
        wars[warIdx] = cached.data;
        loaded++;
        if (loaded >= warTags.length) {
          const updatedRounds = [...this.data.leagueRounds];
          updatedRounds[idx] = { ...updatedRounds[idx], wars };
          this.setData({ leagueRounds: updatedRounds });
        }
      } else {
        wx.cloud.callFunction({
          name: 'cocApiService',
          data: { action: 'getLeagueWar', warTag },
          success: (res) => {
            if (res.result && res.result.ok) {
              wars[warIdx] = res.result.data;
              cache.setCache(warCacheKey, res.result.data);
            } else {
              wars[warIdx] = { error: (res.result && res.result.message) || '加载失败' };
            }
            loaded++;
            if (loaded >= warTags.length) {
              const updatedRounds = [...this.data.leagueRounds];
              updatedRounds[idx] = { ...updatedRounds[idx], wars };
              this.setData({ leagueRounds: updatedRounds });
            }
          },
          fail: () => {
            wars[warIdx] = { error: '网络请求失败' };
            loaded++;
            if (loaded >= warTags.length) {
              const updatedRounds = [...this.data.leagueRounds];
              updatedRounds[idx] = { ...updatedRounds[idx], wars };
              this.setData({ leagueRounds: updatedRounds });
            }
          }
        });
      }
    });
  },

  // 切换部落
  onSwitchClan() {
    wx.navigateTo({ url: '/pages/clan/bind/bind' });
  },

  // 跳转到部落联赛报名
  goCwlSignup() {
    wx.navigateTo({ url: '/pages/league/signup/signup' });
  },

  // 折叠
  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  // 复制 JSON
  onCopyJson(e) {
    const type = e.currentTarget.dataset.type;
    let data = '';
    if (type === 'war') data = this.data.rawJsonWar;
    else if (type === 'warlog') data = this.data.rawJsonWarLog;
    else if (type === 'cwl') data = this.data.rawJsonCwl;
    if (!data) return;
    wx.setClipboardData({ data, success: () => { wx.showToast({ title: '已复制', icon: 'success' }); } });
  },

  // 格式化工具（在 WXML 中无法直接调用 module.exports，需通过 data 或方法暴露）
  formatWarState(state) { return formatWarState(state); },
  formatWarResult(result) { return formatWarResult(result); },
  formatCocTime(t) { return formatCocTime(t); }
});
