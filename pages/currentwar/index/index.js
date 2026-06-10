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

/**
 * 格式化时间戳为 MM-DD HH:mm (北京时间 UTC+8)
 */
function formatShortDate(cocTime) {
  const ms = parseCocTimeMs(cocTime);
  if (!ms) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mo}-${dd} ${hh}:${mm}`;
}

function getWarResultType(ourStars, enemyStars, ourDestruction, enemyDestruction) {
  if (ourStars > enemyStars) return 'win';
  if (ourStars < enemyStars) return 'loss';
  if (ourDestruction > enemyDestruction) return 'win';
  if (ourDestruction < enemyDestruction) return 'loss';
  return 'tie';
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
    countdownClass: '',
    
    // 成员收起状态
    collapseOur: true,
    collapseEnemy: true
  },

  // 展开收起
  toggleCollapse(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] });
  },

  // timer 不放入 data，避免 setData 序列化
  countdownTimer: null,

  onLoad(options) {
    const incomingTag = options && (options.tag || options.clanTag);
    if (incomingTag) {
      const decodedTag = decodeURIComponent(incomingTag);
      this.loadCurrentWar(decodedTag);
      return;
    }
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

    const sortedOurMembers = (ourSide.members || []).slice().sort((a, b) => a.mapPosition - b.mapPosition);
    const sortedEnemyMembers = (enemySide.members || []).slice().sort((a, b) => a.mapPosition - b.mapPosition);

    const ourPosMap = {};
    sortedOurMembers.forEach((m, index) => {
        ourPosMap[m.tag] = index + 1; // 重新分配位次
    });

    const enemyPosMap = {};
    sortedEnemyMembers.forEach((m, index) => {
        enemyPosMap[m.tag] = index + 1; // 重新分配位次
    });

    // 处理我方成员
    const ourMembers = sortedOurMembers.map((m, index) => {
      const attacks = (m.attacks || []).map(a => {
        const def = sortedEnemyMembers.find(em => em.tag === a.defenderTag);
        return {
          ...a,
          defenderName: def ? def.name : '未知',
          defenderMapPosition: def ? enemyPosMap[a.defenderTag] : '?'
        };
      });
      const bestOpp = m.bestOpponentAttack || null;
      return {
        ...m,
        mapPosition: index + 1, // 覆盖为从1开始的正向位次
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
    const enemyMembers = sortedEnemyMembers.map((m, index) => {
      const attacks = (m.attacks || []).map(a => {
        const def = sortedOurMembers.find(om => om.tag === a.defenderTag);
        return {
          ...a,
          defenderName: def ? def.name : '未知',
          defenderMapPosition: def ? ourPosMap[a.defenderTag] : '?'
        };
      });
      return {
        ...m,
        mapPosition: index + 1, // 覆盖为从1开始的正向位次
        attacks,
        attackCount: attacks.length,
        starsEarned: attacks.reduce((s, a) => s + (a.stars || 0), 0)
      };
    });

    const processedWar = {
      ...war,
      stateText: this.translateState(war.state),
      stateClass: this.getStateClass(war.state),
      startTimeFormatted: formatShortDate(war.startTime),
      endTimeFormatted: formatShortDate(war.endTime),
      ourSide: { ...ourSide, members: ourMembers },
      enemySide: { ...enemySide, members: enemyMembers },
      ourDestruction: ourSide.destructionPercentage || 0,
      enemyDestruction: enemySide.destructionPercentage || 0,
      ourStars: ourSide.stars || 0,
      enemyStars: enemySide.stars || 0,
      ourAttacks: ourSide.attacks || 0,
      enemyAttacks: enemySide.attacks || 0,
      resultType: getWarResultType(
        ourSide.stars || 0,
        enemySide.stars || 0,
        ourSide.destructionPercentage || 0,
        enemySide.destructionPercentage || 0
      )
    };

    const teamSize = war.teamSize || 0;
    const attacksPerMember = war.attacksPerMember || (teamSize === 50 ? 1 : 2);
    const totalAttacks = teamSize * attacksPerMember;
    const usedAttacks = ourSide.attacks || 0;
    const remainingAttacks = totalAttacks - usedAttacks;
    const officialStars = ourSide.stars || 0;
    const officialDestructionText = (ourSide.destructionPercentage || 0).toFixed(2);

    const warStats = {
      usedAttacks,
      totalAttacks,
      remainingAttacks,
      officialStars,
      officialDestructionText
    };

    this.setData({ 
      war: processedWar, 
      warStats,
      clanName: ourSide.name || '',
      clanLevel: ourSide.clanLevel || 0,
      clanBadgeUrl: ourSide.badgeUrls ? ourSide.badgeUrls.small : '',
      loading: false 
    });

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

  getStateClass(state) {
    const map = {
      preparation: 'state-prepare',
      inWar: 'state-battle',
      warEnded: 'state-ended'
    };
    return map[state] || 'state-ended';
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
        if (!res.result || !res.result.ok) {
          wx.hideLoading();
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        wx.setStorageSync('selectedClanTag', clanTag);
        
        wx.cloud.callFunction({
           name: 'cocApiService',
           data: { action: 'getLeagueGroup', tag: clanTag },
           success: (cwlRes) => {
              let isCwl = false;
              if (cwlRes.result && cwlRes.result.ok && cwlRes.result.data && cwlRes.result.data.state && cwlRes.result.data.state !== 'notInWar') {
                 isCwl = true;
              }
              
              if (isCwl) {
                 wx.hideLoading();
                 wx.redirectTo({ url: '/pages/league/stats/stats?tag=' + encodeURIComponent(clanTag) });
              } else {
                 wx.cloud.callFunction({
                    name: 'cocApiService',
                    data: { action: 'getCurrentWar', tag: clanTag },
                    success: (warRes) => {
                       wx.hideLoading();
                       let isWar = false;
                       if (warRes.result && warRes.result.ok && warRes.result.data && warRes.result.data.state && warRes.result.data.state !== 'notInWar') {
                          isWar = true;
                       }
                       if (isWar) {
                          wx.redirectTo({ url: '/pages/currentwar/index/index' });
                       } else {
                          wx.redirectTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(clanTag) });
                       }
                    },
                    fail: () => {
                       wx.hideLoading();
                       wx.redirectTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(clanTag) });
                    }
                 });
              }
           },
           fail: () => {
              wx.hideLoading();
              wx.redirectTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(clanTag) });
           }
        });
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      }
    });
  },

  // 复制标签
  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  // 玩家下钻
  goPlayerDetail(e) {
    const targetTag = e.currentTarget.dataset.tag;
    if (targetTag) {
      const pages = getCurrentPages();
      
      if (pages.length >= 2) {
        const prevPage = pages[pages.length - 2];
        if (prevPage.route === 'pages/player/detail/detail') {
          const prevTag = prevPage.data.targetTag || prevPage.options.tag;
          if (prevTag && decodeURIComponent(prevTag) === targetTag) {
            wx.navigateBack({ delta: 1 });
            return;
          }
        }
      }

      if (pages.length >= 9) {
        wx.redirectTo({
          url: `/pages/player/detail/detail?tag=${encodeURIComponent(targetTag)}`
        });
        return;
      }

      wx.navigateTo({
        url: `/pages/player/detail/detail?tag=${encodeURIComponent(targetTag)}`
      });
    }
  }
});
