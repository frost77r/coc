// pages/currentwar/index/index.js
// 当前部落战 - 实时战况

/**
 * 解析 COC 时间格式 20240101T120000.000Z 为毫秒时间戳
 */
function parseCocTimeMs(cocTime) {
  const match = String(cocTime || '').match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return 0;
  const [, y, mo, d, h, mi, s] = match;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
}

/**
 * 格式化毫秒为 HH:mm:ss
 */
function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    war: null,
    ourSide: null,
    enemySide: null,

    // 倒计时
    countdownVisible: false,
    countdownText: '',
    countdownLabel: '',
    countdownClass: ''
  },

  // timer 不放入 data，避免 setData 序列化
  countdownTimer: null,

  onLoad() {
    this.detectClan();
  },

  onHide() {
    this.clearCountdownTimer();
  },

  onUnload() {
    this.clearCountdownTimer();
  },

  clearCountdownTimer() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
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
          this.processWarData(war);
        } else {
          this.setData({ error: (result && result.message) || '暂无部落战数据', loading: false });
        }
      },
      fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
    });
  },

  processWarData(war) {
    const ourSide = war.clan || {};
    const enemySide = war.opponent || {};

    // 处理我方成员
    const ourMembers = (ourSide.members || []).map(m => {
      const attacks = m.attacks || [];
      const bestOpp = m.bestOpponentAttack || null;
      return {
        ...m,
        attacks,
        attackCount: attacks.length,
        starsEarned: attacks.reduce((s, a) => s + (a.stars || 0), 0),
        bestOppDef: bestOpp ? {
          name: '敌方',
          stars: bestOpp.stars,
          destruction: bestOpp.destructionPercentage
        } : null
      };
    });

    // 处理敌方成员
    const enemyMembers = (enemySide.members || []).map(m => {
      const attacks = m.attacks || [];
      return {
        ...m,
        attacks,
        attackCount: attacks.length,
        starsEarned: attacks.reduce((s, a) => s + (a.stars || 0), 0)
      };
    });

    const processedWar = {
      ...war,
      stateText: this.translateState(war.state),
      ourSide: { ...ourSide, members: ourMembers },
      enemySide: { ...enemySide, members: enemyMembers },
      ourDestruction: ourSide.destructionPercentage || 0,
      enemyDestruction: enemySide.destructionPercentage || 0,
      ourStars: ourSide.stars || 0,
      enemyStars: enemySide.stars || 0,
      ourAttacks: ourSide.attacks || 0,
      enemyAttacks: enemySide.attacks || 0
    };

    this.setData({ war: processedWar, loading: false });

    // 根据 war.state 设置倒计时
    this.setupCountdown(war);
  },

  setupCountdown(war) {
    this.clearCountdownTimer();

    if (war.state === 'preparation') {
      // 准备日：开战倒计时 → startTime
      const targetMs = parseCocTimeMs(war.startTime);
      if (targetMs > 0) {
        this.setData({
          countdownVisible: true,
          countdownLabel: '开战倒计时',
          countdownClass: 'prepare'
        });
        this.startCountdown(targetMs);
      }
    } else if (war.state === 'inWar') {
      // 战斗日：结束倒计时 → endTime
      const targetMs = parseCocTimeMs(war.endTime);
      if (targetMs > 0) {
        this.setData({
          countdownVisible: true,
          countdownLabel: '结束倒计时',
          countdownClass: 'battle'
        });
        this.startCountdown(targetMs);
      }
    } else {
      // warEnded：不显示倒计时
      this.setData({
        countdownVisible: false,
        countdownText: '',
        countdownLabel: '',
        countdownClass: ''
      });
    }
  },

  startCountdown(targetMs) {
    const tick = () => {
      const now = Date.now();
      const diff = targetMs - now;

      if (diff <= 0) {
        this.clearCountdownTimer();
        this.setData({ countdownText: '00:00:00' });
        // 倒计时归零后刷新一次
        if (this.data.clanTag) {
          this.loadCurrentWar(this.data.clanTag);
        }
        return;
      }

      this.setData({ countdownText: formatDuration(diff) });
    };

    tick();
    this.countdownTimer = setInterval(tick, 1000);
  },

  translateState(state) {
    const map = {
      'preparation': '准备阶段',
      'inWar': '战斗中',
      'warEnded': '已结束'
    };
    return map[state] || state;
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
