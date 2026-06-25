// pages/league/stats/stats.js
// 联赛战绩统计 - 联赛结束后的数据汇总

var cocDomain = require('../../../utils/cache/domains/coc');
var bindingDomain = require('../../../utils/cache/domains/binding');

// CWL 联赛：只有 preparation / inWar 才算当前联赛入口
function isActiveCwlGroup(group) {
  if (!group || !group.state) return false;
  return ['preparation', 'inWar'].indexOf(group.state) !== -1;
}

// 普通部落战：preparation / inWar / warEnded 都算有效
function isActiveCurrentWar(war) {
  if (!war || !war.state) return false;
  return ['preparation', 'inWar', 'warEnded'].indexOf(war.state) !== -1;
}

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

/**
 * 带并发限制的 Promise 执行器
 * @param {Array} items - 任务参数列表
 * @param {Function} fn - 返回 Promise 的函数 (item) => Promise
 * @param {Number} limit - 最大并发数
 * @returns {Promise<Array>}
 */
function parallelLimit(items, fn, limit) {
  var results = new Array(items.length);
  var nextIndex = 0;

  function worker() {
    if (nextIndex >= items.length) return Promise.resolve();
    var idx = nextIndex++;
    return fn(items[idx]).then(function(res) {
      results[idx] = res;
      return worker();
    });
  }

  var workers = [];
  for (var i = 0; i < Math.min(limit, items.length); i++) {
    workers.push(worker());
  }
  return Promise.all(workers).then(function() {
    return results;
  });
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
    var self = this;
    var clanTag = wx.getStorageSync('selectedClanTag') || '';
    if (!clanTag) {
      bindingDomain.getPlayers({ preferCache: true, backgroundRefresh: true }).then(function(res) {
        var players = res.data || [];
        if (players.length > 0) {
          var player = players[0];
          if (player.clanTag) {
            self.setData({ clanTag: player.clanTag });
            self.loadLeagueGroup(player.clanTag);
          } else {
            self.setData({ error: '请先绑定部落', loading: false });
          }
        } else {
          self.setData({ error: '请先绑定玩家账号', loading: false });
        }
      }).catch(function() {
        self.setData({ error: '网络请求失败', loading: false });
      });
    } else {
      this.setData({ clanTag: clanTag });
      this.loadLeagueGroup(clanTag);
    }
  },

  loadLeagueGroup(tag, options) {
    var self = this;
    var opts = options || {};
    this.setData({ loading: true, error: '' });

    return cocDomain.getLeagueGroup(tag, {
      preferCache: true,
      backgroundRefresh: true,
      forceRefresh: !!opts.forceRefresh
    }).then(function(res) {
      var group = res.data;
      if (!group) {
        self.setData({ error: '暂无联赛数据', loading: false });
        return;
      }

      var seasonFormatted = group.season || '';
      if (seasonFormatted.includes('-')) {
        var parts = seasonFormatted.split('-');
        seasonFormatted = parts[0] + '年' + parseInt(parts[1]) + '月赛季';
      }

      var myClan = (group.clans || []).find(function(c) { return c.tag === tag; });
      var cName = '', cLevel = 0, cBadge = '';
      if (myClan) {
         cName = myClan.name;
         cLevel = myClan.clanLevel;
         cBadge = myClan.badgeUrls ? myClan.badgeUrls.small : '';
      }

      var statusText = '未知';
      var statusClass = 'unknown';
      if (group.state === 'inWar') { statusText = '对战中'; statusClass = 'in-war'; }
      else if (group.state === 'preparation') { statusText = '准备日'; statusClass = 'prep'; }
      else if (group.state === 'ended') { statusText = '已结束'; statusClass = 'ended'; }

      self.setData({
        leagueGroup: group,
        seasonFormatted: seasonFormatted,
        statusText: statusText,
        statusClass: statusClass,
        clanName: cName,
        clanLevel: cLevel,
        clanBadgeUrl: cBadge
      });

      if (group.rounds && group.rounds.length > 0) {
        return self.loadAllWarStats(group, { forceRefresh: !!opts.forceRefresh });
      } else {
        self.setData({ loading: false });
      }
    }).catch(function() {
      self.setData({ error: '网络请求失败', loading: false });
    });
  },

  loadAllWarStats(group, options) {
    var self = this;
    var opts = options || {};
    var allWarTags = [];
    group.rounds.forEach(function(round) {
      (round.warTags || []).forEach(function(tag) {
        if (tag && tag !== '#0') allWarTags.push(tag);
      });
    });

    if (allWarTags.length === 0) {
      this.setData({ loading: false });
      return Promise.resolve();
    }

    // 如果是强制刷新，只对未结束的战争使用 forceRefresh
    var shouldForceRefresh = function(warTag) {
      return !!opts.forceRefresh;
    };

    // 获取缓存中已有的 war 数据来判断是否已结束
    // 对于已经结束的战争，缓存会自动使用长 TTL，无需强制刷新
    var fetchWar = function(warTag) {
      var force = opts.forceRefresh ? true : false;
      return cocDomain.getLeagueWar(warTag, {
        preferCache: true,
        forceRefresh: force
      }).then(function(res) {
        return { warTag: warTag, data: res.data, ok: true };
      }).catch(function() {
        return { warTag: warTag, data: null, ok: false };
      });
    };

    // 并发限制为 4
    return parallelLimit(allWarTags, fetchWar, 4).then(function(warResults) {
      // 统一为与原代码兼容的 results 格式
      var results = warResults.map(function(r) {
        return { warTag: r.warTag, result: { ok: r.ok, data: r.data } };
      });

      var clanData = {};
      (group.clans || []).forEach(function(c) {
          var totalTh = 0;
          var thCount = 0;
          (c.members || []).forEach(function(m) {
            var th = m.townHallLevel || m.townhallLevel;
            if (th) {
                totalTh += th;
                thCount++;
            }
          });

          c.avgTh = thCount > 0 ? (totalTh / thCount).toFixed(1) : '-';
          c.membersText = c.members ? c.members.length : 0;

        clanData[c.tag] = {
          name: c.name,
          tag: c.tag,
          badgeUrls: c.badgeUrls,
          clanLevel: c.clanLevel,
          members: c.members,
          avgTh: c.avgTh,
          membersText: c.membersText,
          wins: 0,
          losses: 0,
          ties: 0,
          stars: 0,
          destruction: 0,
          attacks: 0,
          totalScore: 0
        };
      });

      var roundsMatches = [];
      var activeRoundIndex = 0;

      group.rounds.forEach(function(round, roundIndex) {
         var matches = [];
         var hasInProgress = false;

         (round.warTags || []).forEach(function(warTag) {
            if (warTag === '#0') return;
            var warRes = results.find(function(r) { return r.warTag === warTag; });
            if (warRes && warRes.result.ok && warRes.result.data) {
                var war = warRes.result.data;
                if (war.clan && war.clan.destructionPercentage) war.clan.destructionPercentage = parseFloat(war.clan.destructionPercentage.toFixed(2));
                if (war.opponent && war.opponent.destructionPercentage) war.opponent.destructionPercentage = parseFloat(war.opponent.destructionPercentage.toFixed(2));

                war.uniqueId = (war.clan ? war.clan.tag : '') + '-' + (war.opponent ? war.opponent.tag : '');

                // --- 处理本局我方成员攻击详情 ---
                var myClanTag = self.data.clanTag;
                if (war.clan && war.opponent && (war.clan.tag === myClanTag || war.opponent.tag === myClanTag)) {
                    var ourSide = war.clan.tag === myClanTag ? war.clan : war.opponent;
                    var enemySide = war.clan.tag === myClanTag ? war.opponent : war.clan;

                    // CWL中API返回的mapPosition往往是整个赛季名单的序号，并非单场1-15
                    // 需要按原来的mapPosition排序后重新赋1-15的序号
                    var sortedEnemyMembers = (enemySide.members || []).slice().sort(function(a, b) { return a.mapPosition - b.mapPosition; });
                    var enemyPosMap = {};
                    sortedEnemyMembers.forEach(function(m, index) {
                        enemyPosMap[m.tag] = index + 1;
                    });

                    var sortedOurMembers = (ourSide.members || []).slice().sort(function(a, b) { return a.mapPosition - b.mapPosition; });

                    var ourPosMap = {};
                    sortedOurMembers.forEach(function(m, index) {
                        ourPosMap[m.tag] = index + 1;
                    });

                    ourSide.processedMembers = sortedOurMembers.map(function(m, index) {
                        var attack = (m.attacks && m.attacks.length > 0) ? m.attacks[0] : null;
                        var defName = '未知';
                        if (attack) {
                            var enemyM = sortedEnemyMembers.find(function(em) { return em.tag === attack.defenderTag; });
                            if (enemyM) defName = enemyM.name;
                        }
                        return {
                            tag: m.tag,
                            name: m.name,
                            townhallLevel: m.townhallLevel || m.townHallLevel,
                            townHallLevel: m.townhallLevel || m.townHallLevel,
                            mapPosition: m.mapPosition,
                            displayPos: index + 1,
                            hasAttacked: !!attack,
                            attackStars: attack ? attack.stars : 0,
                            attackDest: attack ? attack.destructionPercentage : 0,
                            defPos: attack ? (enemyPosMap[attack.defenderTag] || '?') : null,
                            defName: defName,
                            attacks: m.attacks
                        };
                    });

                    enemySide.processedMembers = sortedEnemyMembers.map(function(m, index) {
                        var attack = (m.attacks && m.attacks.length > 0) ? m.attacks[0] : null;
                        var defName = '未知';
                        if (attack) {
                            var ourM = sortedOurMembers.find(function(om) { return om.tag === attack.defenderTag; });
                            if (ourM) defName = ourM.name;
                        }
                        return {
                            tag: m.tag,
                            name: m.name,
                            townhallLevel: m.townhallLevel || m.townHallLevel,
                            townHallLevel: m.townhallLevel || m.townHallLevel,
                            mapPosition: m.mapPosition,
                            displayPos: index + 1,
                            hasAttacked: !!attack,
                            attackStars: attack ? attack.stars : 0,
                            attackDest: attack ? attack.destructionPercentage : 0,
                            defPos: attack ? (ourPosMap[attack.defenderTag] || '?') : null,
                            defName: defName,
                            attacks: m.attacks
                        };
                    });

                    war.isMyWar = true;
                    war.ourSide = ourSide;
                    war.enemySide = enemySide;
                    war.collapseOur = true;
                    war.collapseEnemy = true;
                    war.stateClass = getStateClass(war.state);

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
                    var c1 = war.clan;
                    var c2 = war.opponent;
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

                    var s1 = c1.stars || 0;
                    var s2 = c2.stars || 0;
                    var d1 = c1.destructionPercentage || 0;
                    var d2 = c2.destructionPercentage || 0;
                    var c1Win = false, c2Win = false;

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
         var myWar = matches.find(function(m) { return m.isMyWar; });
         var roundResult = '';
         if (myWar && myWar.state === 'warEnded') {
             roundResult = myWar.resultType || '';
         }
         roundsMatches.push({ round: roundIndex + 1, matches: matches, roundResult: roundResult });
         if (hasInProgress) {
           activeRoundIndex = roundIndex;
         }
      });

      if (activeRoundIndex === 0) {
        for (var i = roundsMatches.length - 1; i >= 0; i--) {
          if (roundsMatches[i].matches.some(function(m) { return m.state === 'warEnded'; })) {
            activeRoundIndex = i;
            break;
          }
        }
      }

      Object.values(clanData).forEach(function(c) {
         c.totalScore += c.stars;
         c.avgDest = (c.wins + c.losses + c.ties) > 0 ? (c.destruction / (c.wins + c.losses + c.ties)).toFixed(2) : 0;
      });

      var clanStandings = Object.values(clanData).sort(function(a, b) {
          if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
          return b.destruction - a.destruction;
      });

      var myClanTag = self.data.clanTag;
      var memberStats = {};
      results.forEach(function(r) {
        if (!r.result.ok || !r.result.data) return;
        var war = r.result.data;
        if (!war.clan || !war.opponent) return;
        var myClanData = war.clan.tag === myClanTag ? war.clan : (war.opponent.tag === myClanTag ? war.opponent : null);

        if (myClanData && myClanData.members) {
            myClanData.members.forEach(function(m) {
              if (!memberStats[m.tag]) {
                memberStats[m.tag] = {
                  tag: m.tag, name: m.name,
                  townHallLevel: m.townHallLevel || m.townhallLevel,
                  attacks: 0, stars: 0, destruction: 0, threeStars: 0
                };
              }
              (m.attacks || []).forEach(function(a) {
                memberStats[m.tag].attacks++;
                memberStats[m.tag].stars += a.stars || 0;
                memberStats[m.tag].destruction += a.destructionPercentage || 0;
                if (a.stars === 3) memberStats[m.tag].threeStars++;
              });
            });
        }
      });

      var sortedMembers = Object.values(memberStats).map(function(m) {
        return {
          tag: m.tag,
          name: m.name,
          townHallLevel: m.townHallLevel,
          attacks: m.attacks,
          stars: m.stars,
          destruction: m.destruction,
          threeStars: m.threeStars,
          avgDestruction: m.attacks > 0 ? Math.round(m.destruction / m.attacks) : 0
        };
      }).sort(function(a, b) {
         if (b.stars !== a.stars) return b.stars - a.stars;
         return b.avgDestruction - a.avgDestruction;
      });

      self.setData({
        stats: {
          clanStandings: clanStandings,
          roundsMatches: roundsMatches,
          members: sortedMembers
        },
        currentRound: activeRoundIndex,
        loading: false
      }, function() {
         self.updateLiveWarCard();
      });
    }).catch(function() {
      self.setData({ loading: false });
    });
  },

  updateLiveWarCard() {
      var stats = this.data.stats;
      var currentRound = this.data.currentRound;
      if (!stats || !stats.roundsMatches[currentRound]) return;

      var matchIndex = stats.roundsMatches[currentRound].matches.findIndex(function(m) { return m.isMyWar; });
      if (matchIndex !== -1) {
         var match = stats.roundsMatches[currentRound].matches[matchIndex];

         // 强制重新格式化时间并通过 setData 刷新视图
         var st = match.startTimeFormatted;
         var et = match.endTimeFormatted;
         if (!st && match.startTime) st = formatShortDate(match.startTime);
         if (!et && match.endTime) et = formatShortDate(match.endTime);

         var updates = {};
         updates['stats.roundsMatches[' + currentRound + '].matches[' + matchIndex + '].startTimeFormatted'] = st || '-';
         updates['stats.roundsMatches[' + currentRound + '].matches[' + matchIndex + '].endTimeFormatted'] = et || '-';
         this.setData(updates);

         this.setupCountdown(match);
      } else {
         this.clearCountdownTimer();
      }
  },

  setupCountdown(war) {
    this.clearCountdownTimer();

    if (war.state === 'preparation') {
      var targetMs = parseCocTimeMs(war.startTime);
      if (targetMs > 0) {
        this.setData({
          countdownVisible: true,
          countdownLabel: '开战倒计时',
          countdownClass: 'prepare'
        });
        this.startCountdown(targetMs);
      }
    } else if (war.state === 'inWar') {
      var endMs = parseCocTimeMs(war.endTime);
      if (endMs > 0) {
        this.setData({
          countdownVisible: true,
          countdownLabel: '结束倒计时',
          countdownClass: 'battle'
        });
        this.startCountdown(endMs);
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
    var self = this;
    var tick = function() {
      var now = Date.now();
      var diff = targetMs - now;

      if (diff <= 0) {
        self.clearCountdownTimer();
        self.setData({ countdownText: '00:00:00' });
        return;
      }

      self.setData({ countdownText: formatDuration(diff) });
    };

    tick();
    this.countdownTimer = setInterval(tick, 1000);
  },

  switchTab(e) {
    var idx = parseInt(e.currentTarget.dataset.idx);
    this.setData({ currentTab: idx });
  },

  onSwiperChange(e) {
    this.setData({ currentTab: e.detail.current });
  },

  switchRound(e) {
    var self = this;
    var idx = parseInt(e.currentTarget.dataset.idx);
    this.setData({ currentRound: idx }, function() {
        self.updateLiveWarCard();
    });
  },

  onRefresh() {
    if (this.data.clanTag) {
      this.loadLeagueGroup(this.data.clanTag, { forceRefresh: true });
    }
  },

  onPullDownRefresh() {
    var self = this;
    if (!this.data.clanTag) {
      wx.stopPullDownRefresh();
      return;
    }

    this.loadLeagueGroup(this.data.clanTag, { forceRefresh: true }).then(function() {
      wx.stopPullDownRefresh();
    }).catch(function() {
      wx.stopPullDownRefresh();
    });
  },

  // 切换部落
  onSwitchClan() {
    var self = this;
    var currentTag = this.data.clanTag;
    bindingDomain.getClans({ preferCache: true, backgroundRefresh: true }).then(function(res) {
      var clans = res.data || [];
      var candidates = clans.filter(function(c) { return c.clanTag !== currentTag; });
      if (!candidates.length) {
        wx.showToast({ title: '当前暂无可切换部落', icon: 'none' });
        return;
      }
      wx.showActionSheet({
        itemList: candidates.map(function(c) {
          var name = c.clanName || '未命名部落';
          var tag = c.clanTag || '';
          var level = c.clanLevel ? ' · Lv' + c.clanLevel : '';
          return name + ' ' + tag + level;
        }),
        success: function(sheetRes) {
          var selected = candidates[sheetRes.tapIndex];
          self._setDefaultClan(selected);
        }
      });
    }).catch(function() {
      wx.showToast({ title: '获取部落列表失败', icon: 'none' });
    });
  },

  _setDefaultClan(clan) {
    var self = this;
    var clanTag = clan.clanTag || clan.tag;
    wx.showLoading({ title: '切换中...' });
    wx.cloud.callFunction({
      name: 'clanService',
      data: { action: 'setDefaultClan', clanTag: clanTag },
      success: function(res) {
        if (!res.result || !res.result.ok) {
          wx.hideLoading();
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        wx.setStorageSync('selectedClanTag', clanTag);

        // 强制刷新 CWL 状态，避免读到旧缓存
        cocDomain.getLeagueGroup(clanTag, {
          preferCache: false,
          forceRefresh: true,
          staleOnError: true
        }).then(function(cwlRes) {
          var group = cwlRes.data;

          if (isActiveCwlGroup(group)) {
            // CWL 正在进行（preparation 或 inWar），进入联赛战绩页
            wx.hideLoading();
            wx.redirectTo({ url: '/pages/league/stats/stats?tag=' + encodeURIComponent(clanTag) });
            return;
          }

          // CWL 已结束或不存在，检查普通部落战
          cocDomain.getCurrentWar(clanTag, {
            preferCache: false,
            forceRefresh: true,
            staleOnError: true
          }).then(function(warRes) {
            wx.hideLoading();
            var warData = warRes.data;

            if (isActiveCurrentWar(warData)) {
              wx.redirectTo({ url: '/pages/currentwar/index/index?tag=' + encodeURIComponent(clanTag) });
            } else {
              wx.redirectTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(clanTag) });
            }
          }).catch(function() {
            wx.hideLoading();
            wx.redirectTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(clanTag) });
          });
        }).catch(function() {
          wx.hideLoading();
          wx.redirectTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(clanTag) });
        });
      },
      fail: function() {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      }
    });
  },

  // 添加折叠/展开功能
  toggleOurCollapse(e) {
    var idx = e.currentTarget.dataset.idx;
    var stats = this.data.stats;
    var currentRound = this.data.currentRound;
    if (stats && stats.roundsMatches[currentRound] && stats.roundsMatches[currentRound].matches[idx]) {
      var match = stats.roundsMatches[currentRound].matches[idx];
      match.collapseOur = !match.collapseOur;
      this.setData({ stats: stats });
    }
  },

  toggleEnemyCollapse(e) {
    var idx = e.currentTarget.dataset.idx;
    var stats = this.data.stats;
    var currentRound = this.data.currentRound;
    if (stats && stats.roundsMatches[currentRound] && stats.roundsMatches[currentRound].matches[idx]) {
      var match = stats.roundsMatches[currentRound].matches[idx];
      match.collapseEnemy = !match.collapseEnemy;
      this.setData({ stats: stats });
    }
  },

  // 复制标签
  copyTag(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: function() {
          wx.showToast({ title: '标签已复制', icon: 'success' });
        }
      });
    }
  },

  // 玩家下钻
  goPlayerDetail(e) {
    var targetTag = e.currentTarget.dataset.tag;
    if (targetTag) {
      var pages = getCurrentPages();

      if (pages.length >= 2) {
        var prevPage = pages[pages.length - 2];
        if (prevPage.route === 'pages/player/detail/detail') {
          var prevTag = prevPage.data.targetTag || prevPage.options.tag;
          if (prevTag && decodeURIComponent(prevTag) === targetTag) {
            wx.navigateBack({ delta: 1 });
            return;
          }
        }
      }

      if (pages.length >= 9) {
        wx.redirectTo({
          url: '/pages/player/detail/detail?tag=' + encodeURIComponent(targetTag)
        });
        return;
      }

      wx.navigateTo({
        url: '/pages/player/detail/detail?tag=' + encodeURIComponent(targetTag)
      });
    }
  },

  // 导出 CWL 报表
  onExportReport() {
    var self = this;
    var clanTag = this.data.clanTag;
    if (!clanTag) {
      wx.showToast({ title: '请先选择部落', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '导出 CWL 报表',
      content: '将生成完整的 Excel 报表（包含进攻和防守明细），需要等待片刻。',
      confirmText: '开始导出',
      confirmColor: '#27AE60',
      success: function(modalRes) {
        if (!modalRes.confirm) return;

        wx.showLoading({ title: '生成报表中...', mask: true });

        wx.cloud.callFunction({
          name: 'cwlReportService',
          data: { action: 'generateCWLReport', clanTag: clanTag },
          success: function(res) {
            wx.hideLoading();
            var result = res.result || {};
            if (!result.ok) {
              wx.showToast({ title: result.message || '导出失败', icon: 'none' });
              return;
            }

            if (result.cached) {
              wx.showToast({ title: '已从缓存获取', icon: 'success', duration: 1500 });
            }

            if (result.url) {
              wx.downloadFile({
                url: result.url,
                success: function(dlRes) {
                  if (dlRes.statusCode === 200) {
                    wx.openDocument({
                      filePath: dlRes.tempFilePath,
                      fileType: 'xlsx',
                      showMenu: true,
                      success: function() {
                        wx.showToast({ title: '报表已打开', icon: 'success' });
                      },
                      fail: function() {
                        wx.showToast({ title: '文件已下载，请在文件管理中查看', icon: 'none', duration: 3000 });
                      }
                    });
                  } else {
                    wx.showToast({ title: '文件下载失败', icon: 'none' });
                  }
                },
                fail: function() {
                  wx.showToast({ title: '文件下载失败', icon: 'none' });
                }
              });
            }
          },
          fail: function() {
            wx.hideLoading();
            wx.showToast({ title: '网络请求失败，请重试', icon: 'none' });
          }
        });
      }
    });
  }
});
