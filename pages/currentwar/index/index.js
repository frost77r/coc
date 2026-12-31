const { callApi } = require('../../../utils/api');
// pages/currentwar/index/index.js
// 当前部落战 - 实时战况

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
 * 解析 COC 时间格式 20240101T120000.000Z 为毫秒时间戳
 */
function parseCocTimeMs(cocTime) {
  var match = String(cocTime || '').match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return 0;
  return Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], +match[6]);
}

function formatDuration(ms) {
  var total = Math.max(0, Math.floor(ms / 1000));
  var h = String(Math.floor(total / 3600)).padStart(2, '0');
  var m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  var s = String(total % 60).padStart(2, '0');
  return h + ':' + m + ':' + s;
}

function formatShortDate(cocTime) {
  var ms = parseCocTimeMs(cocTime);
  if (!ms) return '';
  var d = new Date(ms + 8 * 3600 * 1000);
  var mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  var dd = String(d.getUTCDate()).padStart(2, '0');
  var hh = String(d.getUTCHours()).padStart(2, '0');
  var mm = String(d.getUTCMinutes()).padStart(2, '0');
  return mo + '-' + dd + ' ' + hh + ':' + mm;
}

function getWarResultType(ourStars, enemyStars, ourDestruction, enemyDestruction) {
  if (ourStars > enemyStars) return 'win';
  if (ourStars < enemyStars) return 'loss';
  if (ourDestruction > enemyDestruction) return 'win';
  if (ourDestruction < enemyDestruction) return 'loss';
  return 'tie';
}

function formatRelativeTime(ts) {
  var diff = Math.max(0, Math.floor((Date.now() - Number(ts || 0)) / 1000));
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  return Math.floor(diff / 86400) + ' 天前';
}

function toCocIso(ms) {
  var d = new Date(ms);
  var p = function(n) { return String(n).padStart(2, '0'); };
  return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate())
    + 'T' + p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) + '.000Z';
}

function mapMonitorMembers(rawList, prefix, isPrep, perMember) {
  var cap = perMember || 2;
  return (rawList || []).map(function(m, idx) {
    var left = isPrep ? cap : Math.max(0, Math.min(cap, Number(m.attacks_left || 0)));
    var used = isPrep ? 0 : Math.max(0, cap - left);
    var pos = Number(m.pos) || (idx + 1);
    var attacks = [];
    if (!isPrep && Array.isArray(m.attacks) && m.attacks.length > 0) {
      m.attacks.forEach(function(a, aIdx) {
        if (!a || !a.used) return;
        if (!a.defender_pos && !a.defender_name && (a.destruction === null || a.destruction === undefined) && (a.stars === null || a.stars === undefined)) return;
        attacks.push({
          order: Number(a.order) || (aIdx + 1),
          defenderTag: '',
          defenderName: a.defender_name || '对手',
          defenderMapPosition: a.defender_pos || '?',
          stars: a.stars === null || a.stars === undefined ? 0 : (Number(a.stars) || 0),
          destructionPercentage: a.destruction === null || a.destruction === undefined ? 0 : Number(a.destruction)
        });
      });
    } else if (!isPrep) {
      for (var i = 0; i < used; i++) {
        var st = i === 0 ? (m.atk1_stars !== undefined ? m.atk1_stars : 0) : (m.atk2_stars !== undefined ? m.atk2_stars : 0);
        attacks.push({
          order: i + 1,
          defenderTag: '',
          defenderName: '对手',
          defenderMapPosition: '?',
          stars: st === null ? 0 : (Number(st) || 0),
          destructionPercentage: 0
        });
      }
    }
    var bestRaw = !isPrep ? (m.best_opponent_attack || m.bestOpponentAttack || null) : null;
    var bestOpponentAttack = bestRaw ? {
      stars: Number(bestRaw.stars || 0),
      destructionPercentage: Number(bestRaw.destruction !== undefined ? bestRaw.destruction : (bestRaw.destructionPercentage || 0))
    } : null;
    var thVal = Number(m.th || m.townhallLevel || m.townHallLevel || 0);
    return {
      tag: prefix + '_' + pos + '_' + idx,
      playerTag: m.tag || '',
      name: m.name || ('#' + pos),
      mapPosition: pos,
      townhallLevel: thVal > 0 ? thVal : '-',
      bestOpponentAttack: bestOpponentAttack,
      attacks: attacks
    };
  });
}

function mapMonitorToWar(res) {
  var snap = res && res.snapshot;
  if (!snap) return null;
  var phaseMap = { prep_day: 'preparation', battle_day: 'inWar', war_ended: 'warEnded' };
  var state = phaseMap[snap.phase] || 'inWar';
  var raw = snap.raw || {};
  var summary = raw.summary || {};
  var isPrep = state === 'preparation';
  var perMember = Number(summary.attacks_per_member) || 2;
  var members = mapMonitorMembers(res.members || [], 'our', isPrep, perMember);
  var enemyMembers = mapMonitorMembers(res.enemyMembers || raw.enemy_members || [], 'enemy', isPrep, perMember);
  var ourUsed = summary.our_attacks_used !== null && summary.our_attacks_used !== undefined
    ? Number(summary.our_attacks_used)
    : members.reduce(function(s, m) { return s + m.attacks.length; }, 0);
  var oppUsed = summary.opp_attacks_used !== null && summary.opp_attacks_used !== undefined
    ? Number(summary.opp_attacks_used)
    : enemyMembers.reduce(function(s, m) { return s + m.attacks.length; }, 0);
  var teamSize = Number(summary.team_size) || Math.max(members.length, enemyMembers.length, snap.memberCount || 0);
  // 优先使用内存直读的绝对 Unix 秒级时间戳（零上传延迟漂移），否则退回 capturedAt + remainingSec
  var endEpochMs = summary.end_epoch ? (Number(summary.end_epoch) * 1000) : 0;
  var targetMs = endEpochMs || (snap.remainingSec ? (Number(snap.capturedAt || Date.now()) + snap.remainingSec * 1000) : 0);
  var startTime = '';
  var endTime = '';
  if (state === 'preparation' && targetMs) {
    startTime = toCocIso(targetMs);
  } else if ((state === 'inWar' || state === 'warEnded') && targetMs) {
    startTime = toCocIso(targetMs - 24 * 3600 * 1000);
    endTime = toCocIso(targetMs);
  }
  var ourBadgeUrl = (res && res.clanMeta && res.clanMeta.customBadgeUrl) || summary.our_badge_url || '';
  var oppBadgeUrl = summary.opp_badge_url || '';
  return {
    state: state,
    teamSize: teamSize,
    attacksPerMember: perMember,
    startTime: startTime,
    endTime: endTime,
    clan: {
      tag: snap.clanTag || '',
      name: snap.ourClan || '我方部落',
      clanLevel: Number(summary.our_clan_level || 0),
      badgeUrls: ourBadgeUrl ? { small: ourBadgeUrl } : undefined,
      stars: Number(summary.our_stars || 0),
      destructionPercentage: Number(summary.our_destruction || 0),
      attacks: ourUsed,
      members: members
    },
    opponent: {
      tag: summary.opp_clan_tag || '',
      name: snap.oppClan || '敌方部落',
      clanLevel: Number(summary.opp_clan_level || 0),
      badgeUrls: oppBadgeUrl ? { small: oppBadgeUrl } : undefined,
      stars: Number(summary.opp_stars || 0),
      destructionPercentage: Number(summary.opp_destruction || 0),
      attacks: oppUsed,
      members: enemyMembers
    }
  };
}

Page({
  data: {
    loading: true,
    error: '',
    clanTag: '',
    war: null,
    ourSide: null,
    enemySide: null,
    countdownVisible: false,
    countdownText: '',
    countdownLabel: '',
    countdownClass: '',
    collapseOur: true,
    collapseEnemy: true,
    monitorMode: false,
    monitorSourceText: '',
    monitorAlert: ''
  },

  countdownTimer: null,
  _loadedOnce: false,

  onLoad(options) {
    var incomingTag = options && (options.tag || options.clanTag);
    var decodedTag = incomingTag ? decodeURIComponent(incomingTag) : '';
    if (options && options.mode === 'monitor') {
      this.setData({ loading: true, error: '', monitorMode: true, clanTag: decodedTag });
      this.loadMonitorFallback(decodedTag, '暂无国服监控上报数据');
      return;
    }
    if (decodedTag) {
      this.loadCurrentWar(decodedTag, { preferCache: true, backgroundRefresh: true });
      return;
    }
    this.detectClan();
  },

  toggleCollapse(e) {
    var key = e.currentTarget.dataset.key;
    if (key) {
      this.setData({ [key]: !this.data[key] });
    }
  },

  onShow() {
    // 如果已加载过，不重复请求（避免从子页面返回时重新 loading）
    // 但如果 clanTag 变了（切换部落后），需要重新加载
  },

  onHide() {
    this.clearCountdownTimer();
  },

  onUnload() {
    this.clearCountdownTimer();
  },

  clearCountdownTimer: function() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  },

  detectClan: function() {
    var self = this;
    var clanTag = wx.getStorageSync('selectedClanTag') || '';
    if (!clanTag) {
      // 使用 bindingDomain 获取玩家列表来检测部落
      bindingDomain.getPlayers({ preferCache: true })
        .then(function(res) {
          var players = res.data || [];
          if (players.length > 0) {
            var player = players[0];
            if (player.clanTag) {
              self.loadCurrentWar(player.clanTag, { preferCache: true, backgroundRefresh: true });
            } else {
              self.setData({ error: '请先绑定部落', loading: false });
            }
          } else {
            self.setData({ error: '请先绑定玩家账号', loading: false });
          }
        })
        .catch(function() {
          self.setData({ error: '网络请求失败', loading: false });
        });
    } else {
      this.loadCurrentWar(clanTag, { preferCache: true, backgroundRefresh: true });
    }
  },

  loadCurrentWar: function(tag, options) {
    var self = this;
    var opts = options || {};
    this.setData({ loading: !this._loadedOnce, error: '', clanTag: tag, monitorSourceText: '', monitorAlert: '' });

    return cocDomain.getCurrentWar(tag, {
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      backgroundRefresh: !!opts.backgroundRefresh
    })
      .then(function(res) {
        var war = res.data;
        if (!war || !war.state || war.state === 'notInWar') {
          return self.loadMonitorFallback(tag, '当前没有进行中的部落战');
        }
        self.processWarData(war);
        self._loadedOnce = true;
      })
      .catch(function() {
        return self.loadMonitorFallback(tag, '网络请求失败');
      });
  },

  loadMonitorFallback: function(tag, fallbackError) {
    var self = this;
    return callApi('warMonitorService', { action: 'getLatest', clanTag: tag })
      .then(function(res) {
        var payload = res && res.result;
        if (!payload || !payload.ok || !payload.snapshot) {
          var msg = (payload && payload.message) || fallbackError || '当前没有进行中的部落战';
          if (!self._loadedOnce || self.data.monitorMode) {
            self.setData({ war: null, error: msg, loading: false });
          }
          return;
        }
        var mapped = mapMonitorToWar(payload);
        var alerts = payload.alerts || [];
        var snap = payload.snapshot || {};
        var isCurrentLoginExpired = snap.alert === 'login_page'
          || alerts.some(function(a) {
            return a.alert_type === 'login_page' && Number(a.created_at || 0) >= Number(snap.capturedAt || 0) && !snap.memberCount;
          });
        self.processWarData(mapped);
        self.setData({
          clanTag: snap.clanTag || tag || '',
          monitorSourceText: ((snap.raw && snap.raw.source === 'memory') ? '国服内存监控 · ' : '国服监控 · ') + formatRelativeTime(snap.capturedAt) + '更新',
          monitorAlert: isCurrentLoginExpired ? '监控账号登录态已过期，请在云手机上重新登录 QQ' : '',
          collapseOur: false
        });
        self._loadedOnce = true;
      })
      .catch(function(err) {
        var msg = (err && err.message) || fallbackError || '当前没有进行中的部落战';
        if (!self._loadedOnce || self.data.monitorMode) {
          self.setData({ war: null, error: msg, loading: false });
        }
      });
  },

  processWarData: function(war) {
    var ourSide = war.clan || {};
    var enemySide = war.opponent || {};

    var sortedOurMembers = (ourSide.members || []).slice().sort(function(a, b) { return a.mapPosition - b.mapPosition; });
    var sortedEnemyMembers = (enemySide.members || []).slice().sort(function(a, b) { return a.mapPosition - b.mapPosition; });

    var ourPosMap = {};
    sortedOurMembers.forEach(function(m, index) { ourPosMap[m.tag] = index + 1; });

    var enemyPosMap = {};
    sortedEnemyMembers.forEach(function(m, index) { enemyPosMap[m.tag] = index + 1; });

    var ourMembers = sortedOurMembers.map(function(m, index) {
      var attacks = (m.attacks || []).map(function(a) {
        var def = a.defenderTag ? sortedEnemyMembers.find(function(em) { return em.tag === a.defenderTag; }) : null;
        return Object.assign({}, a, {
          defenderName: def ? def.name : (a.defenderName || '未知'),
          defenderMapPosition: def ? enemyPosMap[a.defenderTag] : (a.defenderMapPosition || '?')
        });
      });
      var bestOpp = m.bestOpponentAttack || null;
      return Object.assign({}, m, {
        mapPosition: index + 1,
        attacks: attacks,
        attackCount: attacks.length,
        starsEarned: attacks.reduce(function(s, a) { return s + (a.stars || 0); }, 0),
        bestOppDef: bestOpp ? { name: '敌方', stars: bestOpp.stars, destruction: bestOpp.destructionPercentage } : null
      });
    });

    var enemyMembers = sortedEnemyMembers.map(function(m, index) {
      var attacks = (m.attacks || []).map(function(a) {
        var def = a.defenderTag ? sortedOurMembers.find(function(om) { return om.tag === a.defenderTag; }) : null;
        return Object.assign({}, a, {
          defenderName: def ? def.name : (a.defenderName || '未知'),
          defenderMapPosition: def ? ourPosMap[a.defenderTag] : (a.defenderMapPosition || '?')
        });
      });
      var bestOpp = m.bestOpponentAttack || null;
      return Object.assign({}, m, {
        mapPosition: index + 1,
        attacks: attacks,
        attackCount: attacks.length,
        starsEarned: attacks.reduce(function(s, a) { return s + (a.stars || 0); }, 0),
        bestOppDef: bestOpp ? { name: '我方', stars: bestOpp.stars, destruction: bestOpp.destructionPercentage } : null
      });
    });

    var processedWar = Object.assign({}, war, {
      stateText: this.translateState(war.state),
      stateClass: this.getStateClass(war.state),
      startTimeFormatted: formatShortDate(war.startTime),
      endTimeFormatted: formatShortDate(war.endTime),
      ourSide: Object.assign({}, ourSide, { members: ourMembers }),
      enemySide: Object.assign({}, enemySide, { members: enemyMembers }),
      ourDestruction: ourSide.destructionPercentage || 0,
      enemyDestruction: enemySide.destructionPercentage || 0,
      ourStars: ourSide.stars || 0,
      enemyStars: enemySide.stars || 0,
      ourAttacks: ourSide.attacks || 0,
      enemyAttacks: enemySide.attacks || 0,
      resultType: getWarResultType(ourSide.stars || 0, enemySide.stars || 0, ourSide.destructionPercentage || 0, enemySide.destructionPercentage || 0)
    });

    var teamSize = war.teamSize || 0;
    var attacksPerMember = war.attacksPerMember || (teamSize === 50 ? 1 : 2);
    var totalAttacks = teamSize * attacksPerMember;
    var usedAttacks = ourSide.attacks || 0;

    var warStats = {
      usedAttacks: usedAttacks,
      totalAttacks: totalAttacks,
      remainingAttacks: totalAttacks - usedAttacks,
      officialStars: ourSide.stars || 0,
      officialDestructionText: (ourSide.destructionPercentage || 0).toFixed(2)
    };

    this.setData({
      war: processedWar,
      warStats: warStats,
      clanName: ourSide.name || '',
      clanLevel: ourSide.clanLevel || 0,
      clanBadgeUrl: ourSide.badgeUrls ? ourSide.badgeUrls.small : '',
      loading: false
    });

    this.setupCountdown(war);
  },

  setupCountdown: function(war) {
    this.clearCountdownTimer();
    var self = this;

    if (war.state === 'preparation') {
      var targetMs = parseCocTimeMs(war.startTime);
      if (targetMs > 0) {
        this.setData({ countdownVisible: true, countdownLabel: '开战倒计时', countdownClass: 'prepare' });
        this.startCountdown(targetMs);
      }
    } else if (war.state === 'inWar') {
      var targetMs2 = parseCocTimeMs(war.endTime);
      if (targetMs2 > 0) {
        this.setData({ countdownVisible: true, countdownLabel: '结束倒计时', countdownClass: 'battle' });
        this.startCountdown(targetMs2);
      }
    } else {
      this.setData({ countdownVisible: false, countdownText: '', countdownLabel: '', countdownClass: '' });
    }
  },

  startCountdown: function(targetMs) {
    var self = this;
    var tick = function() {
      var now = Date.now();
      var diff = targetMs - now;
      if (diff <= 0) {
        self.clearCountdownTimer();
        self.setData({ countdownText: '00:00:00' });
        if (self.data.clanTag) {
          self.loadCurrentWar(self.data.clanTag, { forceRefresh: true, preferCache: false });
        }
        return;
      }
      self.setData({ countdownText: formatDuration(diff) });
    };
    tick();
    this.countdownTimer = setInterval(tick, 1000);
  },

  translateState: function(state) {
    var map = { 'preparation': '准备阶段', 'inWar': '战斗中', 'warEnded': '已结束' };
    return map[state] || state;
  },

  getStateClass: function(state) {
    var map = { preparation: 'state-prepare', inWar: 'state-battle', warEnded: 'state-ended' };
    return map[state] || 'state-ended';
  },

  onPullDownRefresh: function() {
    if (this.data.monitorMode) {
      Promise.resolve(this.loadMonitorFallback(this.data.clanTag || '', '暂无国服监控上报数据'))
        .finally(function() { wx.stopPullDownRefresh(); });
      return;
    }
    if (!this.data.clanTag) {
      wx.stopPullDownRefresh();
      return;
    }
    Promise.resolve(this.loadCurrentWar(this.data.clanTag, { forceRefresh: true, preferCache: false }))
      .finally(function() { wx.stopPullDownRefresh(); });
  },

  onRefresh: function() {
    if (this.data.monitorMode) {
      this.loadMonitorFallback(this.data.clanTag || '', '暂无国服监控上报数据');
      wx.showToast({ title: '已刷新', icon: 'success' });
      return;
    }
    if (this.data.clanTag) {
      this.loadCurrentWar(this.data.clanTag, { forceRefresh: true, preferCache: false });
      wx.showToast({ title: '已刷新', icon: 'success' });
    } else {
      this.onRetry();
    }
  },

  onOpenMonitorManage: function() {
    wx.navigateTo({
      url: '/pages/toolbox/war-monitor-manage/index'
    });
  },

  onOpenMonitorClanDetail: function() {
    var tag = this.data.clanTag || '';
    if (!tag) return;
    wx.navigateTo({
      url: '/pages/clan/detail/detail?mode=monitor&tag=' + encodeURIComponent(tag)
    });
  },

  onOpenWarPoster: function() {
    var tag = this.data.clanTag || '';
    var monitorFlag = (this.data.monitorMode || this.data.monitorSourceText) ? '&monitor=1' : '';
    wx.navigateTo({
      url: '/pages/toolbox/share-poster/index?mode=war&clanTag=' + encodeURIComponent(tag) + monitorFlag
    });
  },

  onCopyMissingAttacks: function() {
    var war = this.data.war;
    if (!war || !war.ourSide || !Array.isArray(war.ourSide.members)) return;
    var perMember = war.attacksPerMember || (war.teamSize === 50 ? 1 : 2);
    var missing = [];
    var totalRem = 0;
    war.ourSide.members.forEach(function(m) {
      var used = m.attackCount || (Array.isArray(m.attacks) ? m.attacks.length : 0);
      var rem = Math.max(0, perMember - used);
      if (rem > 0) {
        totalRem += rem;
        missing.push('#' + m.mapPosition + ' ' + m.name + '（剩 ' + rem + ' 刀）');
      }
    });
    if (missing.length === 0) {
      wx.showToast({ title: '全员已出满刀', icon: 'none' });
      return;
    }
    var header = '【' + (war.ourSide.name || this.data.clanName || '我方') + '】部落战催刀（'
      + (war.ourStars || 0) + ':' + (war.enemyStars || 0)
      + (this.data.countdownText ? ('，剩余 ' + this.data.countdownText) : '')
      + '，共 ' + missing.length + ' 人剩 ' + totalRem + ' 刀）：';
    wx.setClipboardData({
      data: [header].concat(missing).join('\n'),
      success: function() {
        wx.showToast({ title: '催刀名单已复制', icon: 'success' });
      }
    });
  },

  onRetry: function() {
    this.setData({ error: '', loading: true });
    this._loadedOnce = false;
    if (this.data.monitorMode) {
      this.loadMonitorFallback(this.data.clanTag || '', '暂无国服监控上报数据');
      return;
    }
    this.detectClan();
  },

  onSwitchClan: function() {
    var self = this;
    var currentTag = this.data.clanTag;
    if (this.data.monitorMode || this.data.monitorSourceText) {
      callApi('warMonitorService', { action: 'listMyMonitorOverview' })
        .then(function(res) {
          var r = (res && res.result) || {};
          var all = [].concat(r.myClans || [], r.joinedClans || [], r.unclaimedClans || []);
          var seen = {};
          var list = [];
          all.forEach(function(c) {
            if (c && c.clanTag && !seen[c.clanTag]) {
              seen[c.clanTag] = true;
              list.push(c);
            }
          });
          var items = list.map(function(c) {
            var mark = c.clanTag === currentTag ? '✓ ' : '';
            return mark + (c.clanName || '未命名') + ' ' + c.clanTag;
          });
          items.push('⚙ 管理监控设备与部落...');
          wx.showActionSheet({
            itemList: items,
            success: function(sheetRes) {
              if (sheetRes.tapIndex === list.length) {
                self.onOpenMonitorManage();
                return;
              }
              var picked = list[sheetRes.tapIndex];
              if (picked && picked.clanTag) {
                self.setData({ loading: true, error: '', monitorMode: true, clanTag: picked.clanTag });
                self.loadMonitorFallback(picked.clanTag, '该部落暂无监控上报数据');
              }
            }
          });
        })
        .catch(function() {
          self.onOpenMonitorManage();
        });
      return;
    }
    bindingDomain.getClans({ preferCache: true })
      .then(function(res) {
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
            self._setDefaultClan(candidates[sheetRes.tapIndex]);
          }
        });
      })
      .catch(function() {
        wx.showToast({ title: '获取部落列表失败', icon: 'none' });
      });
  },

  _setDefaultClan: function(clan) {
    var self = this;
    var clanTag = clan.clanTag || clan.tag;
    wx.showLoading({ title: '切换中...' });
    callApi('clanService', { action: 'setDefaultClan', clanTag: clanTag })
      .then(function(res) {
        if (!res.result || !res.result.ok) {
          wx.hideLoading();
          wx.showToast({ title: (res.result && res.result.message) || '切换失败', icon: 'none' });
          return;
        }
        bindingDomain.invalidateClans();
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
      }, function() {
        wx.hideLoading();
        wx.showToast({ title: '切换失败，请重试', icon: 'none' });
      });
  },

  copyTag: function(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({ data: tag, success: function() { wx.showToast({ title: '标签已复制', icon: 'success' }); } });
    }
  },

  goPlayerDetail: function(e) {
    var targetTag = e.currentTarget.dataset.tag;
    if (targetTag && String(targetTag).indexOf('our_') !== 0 && String(targetTag).indexOf('enemy_') !== 0 && String(targetTag).indexOf('pos_') !== 0) {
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
        wx.redirectTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(targetTag) });
        return;
      }
      wx.navigateTo({ url: '/pages/player/detail/detail?tag=' + encodeURIComponent(targetTag) });
    }
  }
});
