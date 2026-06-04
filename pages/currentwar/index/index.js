// pages/currentwar/index/index.js
// 当前部落战 - 实时战况

const { formatWarState, formatWarResult, formatCocTime, formatCocTimeShort, getCocTimeMs, formatDuration, getClanBadgeUrl, formatRole } = require('../../../utils/cocFormat');
const { formatPercent, translateWarLeagueName } = require('../../../utils/cocI18n');
const cache = require('../../../utils/cache');

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',

    // 战况数据 (和 clan/index 保持一致的结构)
    currentWar: null,
    warMembers: [],
    warLog: [], // currentwar页可以不加载 log
    warStats: null,
    warDisplay: null,

    // 倒计时
    warCountdownText: '',
    warCountdownLabel: '',
    warCountdownClass: '',
    warCountdownVisible: false,
    
    // 折叠状态
    collapseWarMembers: false,
    collapseEnemyMembers: false
  },

  onLoad() {
    this.detectClan();
  },

  onHide() {
    this.stopWarCountdown();
  },

  onUnload() {
    this.stopWarCountdown();
  },

  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    if (key) {
      this.setData({ [key]: !this.data[key] });
    }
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
              this.loadCurrentWar(player.clanTag);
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
      this.loadCurrentWar(clanTag);
    }
  },

  loadCurrentWar(tag) {
    this.setData({ loading: true, error: '', clanTag: tag });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCurrentWar', tag },
      success: (res) => {
        const result = res.result || {};
        if (result.ok && result.data) {
          const war = result.data;
          if (!war.state || war.state === 'notInWar') {
            this.setData({ error: '当前没有进行中的部落战', loading: false });
            return;
          }
          
          const warStats = this.calcWarStats(war);
          const warDisplay = this.normalizeWarData(war);
          const warMembers = this.normalizeWarMembers(war);
          
          this.setData({ 
            currentWar: war, 
            warMembers, 
            warStats, 
            warDisplay, 
            loading: false 
          }, () => {
            this.startWarCountdown();
          });

        } else {
          this.setData({ error: (result && result.message) || '暂无部落战数据', loading: false });
        }
      },
      fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
    });
  },

  calcWarStats(war) {
    if (!war || !war.clan) return null;
    const ts = war.teamSize || 0;
    const attacksPerMember = war.attacksPerMember || 2;
    const totalAttacks = ts * attacksPerMember;
    const usedAttacks = war.clan.attacks || 0;
    const remainingAttacks = totalAttacks - usedAttacks;

    return {
      officialStars: war.clan.stars || 0,
      officialDestruction: war.clan.destructionPercentage || 0,
      officialDestructionText: formatPercent(war.clan.destructionPercentage),
      totalAttacks,
      usedAttacks,
      remainingAttacks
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
      state: war.state,
      stateText: formatWarState(war.state),
      liveText: liveMap[war.state] || '未知状态',
      teamSizeText: ts + 'v' + ts,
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

  _processMembers(sideMembers, opponentMembers, maxAttackCount) {
    if (!Array.isArray(sideMembers)) return [];
    const opponentMap = {};
    (opponentMembers || []).forEach(o => { opponentMap[o.tag] = o; });

    return sideMembers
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

  normalizeWarMembers(war) {
    if (!war) return { our: [], enemy: [] };
    const maxAttackCount = war.attacksPerMember || 2;
    const our = this._processMembers((war.clan && war.clan.members) || [], (war.opponent && war.opponent.members) || [], maxAttackCount);
    const enemy = this._processMembers((war.opponent && war.opponent.members) || [], (war.clan && war.clan.members) || [], maxAttackCount);
    return { our, enemy };
  },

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
        setTimeout(() => {
          if (this.data.clanTag) {
            this.loadCurrentWar(this.data.clanTag);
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

  onRefresh() {
    if (this.data.clanTag) this.loadCurrentWar(this.data.clanTag);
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
