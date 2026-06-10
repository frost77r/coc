// pages/league/stats/stats.js
// 联赛战绩统计 - 联赛结束后的数据汇总

/**
 * 解析 COC 时间格式 20240101T120000.000Z 或标准 ISO 格式为毫秒时间戳
 */
function parseCocTimeMs(cocTime) {
  if (!cocTime) return 0;
  const str = String(cocTime);
  // 如果包含连字符，可能已经是标准 ISO 格式，直接解析
  if (str.includes('-')) {
    const ms = Date.parse(str);
    if (!isNaN(ms)) return ms;
  }
  // 否则尝试解析 COC 专有格式 YYYYMMDDTHHMMSS
  const match = str.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return 0;
  const [, y, mo, d, h, mi, s] = match;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
}

/**
 * 格式化时间戳为 MM-DD HH:mm (北京时间 UTC+8)
 */
function formatShortDate(cocTime) {
  const ms = parseCocTimeMs(cocTime);
  if (!ms) return '';
  // 转换为北京时间 (UTC+8)
  const d = new Date(ms + 8 * 3600 * 1000);
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mo}-${dd} ${hh}:${mm}`;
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

function getSideResultType(leftStars, rightStars, leftDestruction, rightDestruction) {
  if (leftStars > rightStars) return 'left-win';
  if (leftStars < rightStars) return 'right-win';
  if (leftDestruction > rightDestruction) return 'left-win';
  if (leftDestruction < rightDestruction) return 'right-win';
  return 'tie';
}

function getStateClass(state) {
  if (state === 'inWar') return 'state-battle';
  if (state === 'preparation') return 'state-prepare';
  return 'state-ended';
}

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    leagueGroup: null,
    stats: null,
    currentTab: 0,
    currentRound: 0,
    seasonFormatted: '',
    statusText: '',
    statusClass: '',
    clanName: '',
    clanLevel: 0,
    clanBadgeUrl: '',
    
    // 倒计时相关
    countdownVisible: false,
    countdownText: '',
    countdownLabel: '',
    countdownClass: ''
  },

  countdownTimer: null,

  onLoad(options) {
    if (options && options.tag) {
       const clanTag = decodeURIComponent(options.tag);
       this.setData({ clanTag });
       this.loadLeagueGroup(clanTag);
    } else {
       this.detectClan();
    }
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
              this.setData({ clanTag: player.clanTag });
              this.loadLeagueGroup(player.clanTag);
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
      this.setData({ clanTag });
      this.loadLeagueGroup(clanTag);
    }
  },

  loadLeagueGroup(tag) {
    this.setData({ loading: true, error: '' });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getLeagueGroup', tag },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          this.setData({ error: result.message || '暂无联赛数据', loading: false });
          return;
        }
        const group = result.data;
        
        let seasonFormatted = group.season || '';
        if (seasonFormatted.includes('-')) {
          const [year, month] = seasonFormatted.split('-');
          seasonFormatted = `${year}年${parseInt(month)}月赛季`;
        }
        
        const myClan = (group.clans || []).find(c => c.tag === tag);
        let cName = '', cLevel = 0, cBadge = '';
        if (myClan) {
           cName = myClan.name;
           cLevel = myClan.clanLevel;
           cBadge = myClan.badgeUrls ? myClan.badgeUrls.small : '';
        }

        let statusText = '未知';
        let statusClass = 'unknown';
        if (group.state === 'inWar') { statusText = '对战中'; statusClass = 'in-war'; }
        else if (group.state === 'preparation') { statusText = '准备日'; statusClass = 'prep'; }
        else if (group.state === 'ended') { statusText = '已结束'; statusClass = 'ended'; }

        this.setData({ 
          leagueGroup: group, 
          seasonFormatted, 
          statusText, 
          statusClass,
          clanName: cName,
          clanLevel: cLevel,
          clanBadgeUrl: cBadge
        });

        if (group.rounds && group.rounds.length > 0) {
          this.loadAllWarStats(group);
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => { this.setData({ error: '网络请求失败', loading: false }); }
    });
  },

  loadAllWarStats(group) {
    const allWarTags = [];
    group.rounds.forEach(round => {
      (round.warTags || []).forEach(tag => {
        if (tag && tag !== '#0') allWarTags.push(tag);
      });
    });

    if (allWarTags.length === 0) {
      this.setData({ loading: false });
      return;
    }

    const promises = allWarTags.map(warTag =>
      new Promise((resolve) => {
        wx.cloud.callFunction({
          name: 'cocApiService',
          data: { action: 'getLeagueWar', warTag },
          success: (res) => resolve({ warTag, result: res.result }),
          fail: () => resolve({ warTag, result: { ok: false } })
        });
      })
    );

    Promise.all(promises).then(results => {
      const clanData = {};
      (group.clans || []).forEach(c => {
          let totalTh = 0;
          let thCount = 0;
          (c.members || []).forEach(m => {
            const th = m.townHallLevel || m.townhallLevel;
            if (th) {
                totalTh += th;
                thCount++;
            }
          });
          
          c.avgTh = thCount > 0 ? (totalTh / thCount).toFixed(1) : '-';
          
          c.membersText = c.members ? c.members.length : 0;
          
        clanData[c.tag] = {
          ...c,
          wins: 0,
          losses: 0,
          ties: 0,
          stars: 0,
          destruction: 0,
          attacks: 0,
          totalScore: 0
        };
      });

      const roundsMatches = [];
      let activeRoundIndex = 0;

      group.rounds.forEach((round, roundIndex) => {
         const matches = [];
         let hasInProgress = false;

         (round.warTags || []).forEach(warTag => {
            if (warTag === '#0') return;
            const warRes = results.find(r => r.warTag === warTag);
            if (warRes && warRes.result.ok && warRes.result.data) {
                const war = warRes.result.data;
                if (war.clan && war.clan.destructionPercentage) war.clan.destructionPercentage = parseFloat(war.clan.destructionPercentage.toFixed(2));
                if (war.opponent && war.opponent.destructionPercentage) war.opponent.destructionPercentage = parseFloat(war.opponent.destructionPercentage.toFixed(2));
                
                war.uniqueId = (war.clan ? war.clan.tag : '') + '-' + (war.opponent ? war.opponent.tag : '');
                
                // --- 追加：处理本局我方成员攻击详情 ---
                const myClanTag = this.data.clanTag;
                if (war.clan && war.opponent && (war.clan.tag === myClanTag || war.opponent.tag === myClanTag)) {
                    let ourSide = war.clan.tag === myClanTag ? war.clan : war.opponent;
                    let enemySide = war.clan.tag === myClanTag ? war.opponent : war.clan;
                    
                    // CWL中API返回的mapPosition往往是整个赛季名单的序号，并非单场1-15
                    // 需要按原来的mapPosition排序后重新赋1-15的序号
                    const sortedEnemyMembers = (enemySide.members || []).slice().sort((a, b) => a.mapPosition - b.mapPosition);
                    const enemyPosMap = {};
                    sortedEnemyMembers.forEach((m, index) => {
                        enemyPosMap[m.tag] = index + 1; // 重新分配1-15
                    });
                    
                    const sortedOurMembers = (ourSide.members || []).slice().sort((a, b) => a.mapPosition - b.mapPosition);
                    
                    const ourPosMap = {};
                    sortedOurMembers.forEach((m, index) => {
                        ourPosMap[m.tag] = index + 1; // 重新分配1-15
                    });
                    
                    ourSide.processedMembers = sortedOurMembers.map((m, index) => {
                        const attack = (m.attacks && m.attacks.length > 0) ? m.attacks[0] : null;
                        let defName = '未知';
                        if (attack) {
                            const enemyM = sortedEnemyMembers.find(em => em.tag === attack.defenderTag);
                            if (enemyM) defName = enemyM.name;
                        }
                        return {
                            ...m,
                            townhallLevel: m.townhallLevel || m.townHallLevel,
                            townHallLevel: m.townhallLevel || m.townHallLevel,
                            displayPos: index + 1, // 重新分配1-15
                            hasAttacked: !!attack,
                            attackStars: attack ? attack.stars : 0,
                            attackDest: attack ? attack.destructionPercentage : 0,
                            defPos: attack ? (enemyPosMap[attack.defenderTag] || '?') : null,
                            defName
                        };
                    });
                    
                    enemySide.processedMembers = sortedEnemyMembers.map((m, index) => {
                        const attack = (m.attacks && m.attacks.length > 0) ? m.attacks[0] : null;
                        let defName = '未知';
                        if (attack) {
                            const ourM = sortedOurMembers.find(om => om.tag === attack.defenderTag);
                            if (ourM) defName = ourM.name;
                        }
                        return {
                            ...m,
                            townhallLevel: m.townhallLevel || m.townHallLevel,
                            townHallLevel: m.townhallLevel || m.townHallLevel,
                            displayPos: index + 1, // 重新分配1-15
                            hasAttacked: !!attack,
                            attackStars: attack ? attack.stars : 0,
                            attackDest: attack ? attack.destructionPercentage : 0,
                            defPos: attack ? (ourPosMap[attack.defenderTag] || '?') : null,
                            defName
                        };
                    });
                    
                    war.isMyWar = true;
                    war.ourSide = ourSide;
                    war.enemySide = enemySide;
                    war.collapseOur = true;
                    war.collapseEnemy = true;
                    war.stateClass = getStateClass(war.state);
                    
                    // 提前格式化好时间，避免在 setupCountdown 中直接修改对象而不触发视图更新
                    if (war.startTime) war.startTimeFormatted = formatShortDate(war.startTime);
                    if (war.endTime) war.endTimeFormatted = formatShortDate(war.endTime);
                }
                // ------------------------------------

                matches.push(war);

                if (war.state === 'inWar') hasInProgress = true;

                if (war.clan && war.opponent) {
                    war.scoreSideResult = getSideResultType(
                      war.clan.stars || 0,
                      war.opponent.stars || 0,
                      war.clan.destructionPercentage || 0,
                      war.opponent.destructionPercentage || 0
                    );
                }

                if (war.state === 'warEnded' && war.clan && war.opponent) {
                    const c1 = war.clan;
                    const c2 = war.opponent;
                    if(clanData[c1.tag]) {
                        clanData[c1.tag].stars += c1.stars || 0;
                        clanData[c1.tag].destruction += c1.destructionPercentage || 0;
                        clanData[c1.tag].attacks += c1.attacks || 0;
                    }
                    if(clanData[c2.tag]) {
                        clanData[c2.tag].stars += c2.stars || 0;
                        clanData[c2.tag].destruction += c2.destructionPercentage || 0;
                        clanData[c2.tag].attacks += c2.attacks || 0;
                    }
                    
                    const s1 = c1.stars || 0;
                    const s2 = c2.stars || 0;
                    const d1 = c1.destructionPercentage || 0;
                    const d2 = c2.destructionPercentage || 0;
                    let c1Win = false, c2Win = false;
                    
                    if (s1 > s2) c1Win = true;
                    else if (s1 < s2) c2Win = true;
                    else if (d1 > d2) c1Win = true;
                    else if (d1 < d2) c2Win = true;
                    
                    if (c1Win) {
                        if(clanData[c1.tag]) { clanData[c1.tag].wins++; clanData[c1.tag].totalScore += 10; }
                        if(clanData[c2.tag]) clanData[c2.tag].losses++;
                    } else if (c2Win) {
                        if(clanData[c2.tag]) { clanData[c2.tag].wins++; clanData[c2.tag].totalScore += 10; }
                        if(clanData[c1.tag]) clanData[c1.tag].losses++;
                    } else {
                        if(clanData[c1.tag]) clanData[c1.tag].ties++;
                        if(clanData[c2.tag]) clanData[c2.tag].ties++;
                    }
                    
                    if (war.isMyWar) {
                        if ((war.clan.tag === myClanTag && c1Win) || (war.opponent.tag === myClanTag && c2Win)) {
                            war.resultType = 'win';
                        } else if ((war.clan.tag === myClanTag && c2Win) || (war.opponent.tag === myClanTag && c1Win)) {
                            war.resultType = 'loss';
                        } else {
                            war.resultType = 'tie';
                        }
                    }
                }
            }
         });
         // 获取当前round属于我方的战绩，用于顶部按钮变色
         const myWar = matches.find(m => m.isMyWar);
         let roundResult = '';
         if (myWar && myWar.state === 'warEnded') {
             roundResult = myWar.resultType || '';
         }
         roundsMatches.push({ round: roundIndex + 1, matches, roundResult });
         if (hasInProgress) {
           activeRoundIndex = roundIndex;
         }
      });

      if (activeRoundIndex === 0) {
        for (let i = roundsMatches.length - 1; i >= 0; i--) {
          if (roundsMatches[i].matches.some(m => m.state === 'warEnded')) {
            activeRoundIndex = i;
            break;
          }
        }
      }

      Object.values(clanData).forEach(c => {
         c.totalScore += c.stars;
         c.avgDest = (c.wins + c.losses + c.ties) > 0 ? (c.destruction / (c.wins + c.losses + c.ties)).toFixed(2) : 0;
      });
      
      const clanStandings = Object.values(clanData).sort((a, b) => {
          if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
          return b.destruction - a.destruction;
      });

      const myClanTag = this.data.clanTag;
      const memberStats = {};
      results.forEach(({ result }) => {
        if (!result.ok || !result.data) return;
        const war = result.data;
        if (!war.clan || !war.opponent) return;
        const myClanData = war.clan.tag === myClanTag ? war.clan : (war.opponent.tag === myClanTag ? war.opponent : null);
        
        if (myClanData && myClanData.members) {
            myClanData.members.forEach(m => {
              if (!memberStats[m.tag]) {
                memberStats[m.tag] = {
                  tag: m.tag, name: m.name,
                  townHallLevel: m.townHallLevel || m.townhallLevel,
                  attacks: 0, stars: 0, destruction: 0, threeStars: 0
                };
              }
              (m.attacks || []).forEach(a => {
                memberStats[m.tag].attacks++;
                memberStats[m.tag].stars += a.stars || 0;
                memberStats[m.tag].destruction += a.destructionPercentage || 0;
                if (a.stars === 3) memberStats[m.tag].threeStars++;
              });
            });
        }
      });

      const sortedMembers = Object.values(memberStats).map(m => ({
        ...m,
        avgDestruction: m.attacks > 0 ? Math.round(m.destruction / m.attacks) : 0
      })).sort((a, b) => {
         if (b.stars !== a.stars) return b.stars - a.stars;
         return b.avgDestruction - a.avgDestruction;
      });

      this.setData({
        stats: {
          clanStandings,
          roundsMatches,
          members: sortedMembers
        },
        currentRound: activeRoundIndex,
        loading: false
      }, () => {
         this.updateLiveWarCard();
      });
    });
  },
  
  updateLiveWarCard() {
      const { stats, currentRound } = this.data;
      if (!stats || !stats.roundsMatches[currentRound]) return;
      
      const matchIndex = stats.roundsMatches[currentRound].matches.findIndex(m => m.isMyWar);
      if (matchIndex !== -1) {
         const match = stats.roundsMatches[currentRound].matches[matchIndex];
         
         // 强制重新格式化时间并通过 setData 刷新视图，确保不论什么状态都能显示
         let st = match.startTimeFormatted;
         let et = match.endTimeFormatted;
         if (!st && match.startTime) st = formatShortDate(match.startTime);
         if (!et && match.endTime) et = formatShortDate(match.endTime);
         
         const updates = {};
         updates[`stats.roundsMatches[${currentRound}].matches[${matchIndex}].startTimeFormatted`] = st || '-';
         updates[`stats.roundsMatches[${currentRound}].matches[${matchIndex}].endTimeFormatted`] = et || '-';
         this.setData(updates);
         
         this.setupCountdown(match);
      } else {
         this.clearCountdownTimer();
      }
  },

  setupCountdown(war) {
    this.clearCountdownTimer();
    
    // We handle the text formatting in updateLiveWarCard via setData.
    // Here we just handle the countdown timer logic.

    if (war.state === 'preparation') {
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
        // Optionally refresh here if needed, but for league stats pulling all data is heavy
        return;
      }

      this.setData({ countdownText: formatDuration(diff) });
    };

    tick();
    this.countdownTimer = setInterval(tick, 1000);
  },

  switchTab(e) {
    const idx = parseInt(e.currentTarget.dataset.idx);
    this.setData({ currentTab: idx });
  },

  onSwiperChange(e) {
    this.setData({ currentTab: e.detail.current });
  },

  switchRound(e) {
    const idx = parseInt(e.currentTarget.dataset.idx);
    this.setData({ currentRound: idx }, () => {
        this.updateLiveWarCard();
    });
  },

  onRefresh() {
    if (this.data.clanTag) this.loadLeagueGroup(this.data.clanTag);
  },

  onPullDownRefresh() {
    this.onRefresh();
    wx.stopPullDownRefresh();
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

  // 添加折叠/展开功能
  toggleOurCollapse(e) {
    const idx = e.currentTarget.dataset.idx;
    const stats = this.data.stats;
    const currentRound = this.data.currentRound;
    if (stats && stats.roundsMatches[currentRound] && stats.roundsMatches[currentRound].matches[idx]) {
      const match = stats.roundsMatches[currentRound].matches[idx];
      match.collapseOur = !match.collapseOur;
      this.setData({ stats });
    }
  },

  toggleEnemyCollapse(e) {
    const idx = e.currentTarget.dataset.idx;
    const stats = this.data.stats;
    const currentRound = this.data.currentRound;
    if (stats && stats.roundsMatches[currentRound] && stats.roundsMatches[currentRound].matches[idx]) {
      const match = stats.roundsMatches[currentRound].matches[idx];
      match.collapseEnemy = !match.collapseEnemy;
      this.setData({ stats });
    }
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
