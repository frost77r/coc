// pages/currentwar/index/index.js
// 当前部落战 - 实时战况

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    war: null,
    ourSide: null,
    enemySide: null,
    remainingTime: '',
    timer: null
  },

  onLoad() {
    this.detectClan();
  },

  onUnload() {
    if (this.data.timer) clearInterval(this.data.timer);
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

    // 启动倒计时
    if (war.endTime) {
      this.startCountdown(war.endTime);
    }
  },

  translateState(state) {
    const map = {
      'preparation': '准备阶段',
      'inWar': '战斗中',
      'warEnded': '已结束'
    };
    return map[state] || state;
  },

  updateCountdown(endTime) {
    const end = new Date(endTime.replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})\.\d+Z/, '$1-$2-$3T$4:$5:$6Z'));
    const now = new Date();
    const diff = end - now;

    if (diff <= 0) {
      this.setData({ remainingTime: '已结束' });
      return;
    }

    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    this.setData({ remainingTime: `${hrs}小时${mins}分` });
  },

  startCountdown(endTime) {
    if (this.data.timer) clearInterval(this.data.timer);
    this.updateCountdown(endTime);
    const timer = setInterval(() => this.updateCountdown(endTime), 60000);
    this.setData({ timer });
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
