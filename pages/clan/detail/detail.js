var warStatus = require('../../../utils/warStatus');
var iconService = require('../../../utils/cocIconService');
var cocDomain = require('../../../utils/cache/domains/coc');
var haptics = require('../../../utils/haptics');

Page({
  data: {
    clan: null,
    members: [],
    loading: true,
    error: '',
    clanWarStatus: 'none',
    collapseMembers: true,
    warLog: [],
    collapseWarLog: true,
    warLogPrivate: false,
    clanWarIconUrl: iconService.getStaticIcon('clan-war'),
    clanCwlIconUrl: iconService.getStaticIcon('clan-cwl'),
    capitalSeasons: [],
    collapseCapital: true,
    expandedCapitalIndex: -1,
    cwlActive: false,
    collapseActivity: true,
    activitySort: 'score', // 'score' | 'donations' | 'ratio' | 'raid'
    activityList: [],
    activitySummary: null
  },

  shareCardData: null,

  // ... imports or utils
  formatCocTime(str) {
    if (!str) return '';
    const m = str.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
    if (!m) return str;
    return `${m[1]}/${m[2]}/${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  },
  _shortTime(full) {
    if (!full) return '';
    const m = full.match(/(\d{4})[\/-](\d{2})[\/-](\d{2})\s+(\d{2}:\d{2})/);
    if (m) return m[2] + '-' + m[3] + ' ' + m[4];
    return full;
  },
  formatWarResult(result) {
    if (result === 'win') return '胜利';
    if (result === 'lose' || result === 'lost') return '失败';
    if (result === 'tie') return '平局';
    return '未知';
  },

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
  },

  onLoad(options) {
    const tag = options.tag || options.clanTag;
    if (tag) {
      const decodedTag = decodeURIComponent(tag);
      this.setData({ clanTag: decodedTag });
      this.loadClan(decodedTag);
      this.loadClanWarStatus(decodedTag);
    }
  },

  onShow() {
    // _loadedOnce pattern: only show full loading on first load
    if (this._loadedOnce) return;
    this._loadedOnce = true;
  },

  onPullDownRefresh() {
    var tag = this.data.clanTag;
    if (!tag) {
      wx.stopPullDownRefresh();
      return;
    }
    this._loadAllData(tag, { forceRefresh: true });
  },

  onRetry() {
    var tag = this.data.clanTag;
    if (!tag) return;
    haptics.tap();
    this._loadAllData(tag, { forceRefresh: true });
  },

  _loadAllData(tag, opts) {
    if (!this.data.clan) {
      this.setData({ loading: true, error: '' });
    } else if (this.data.error) {
      this.setData({ error: '' });
    }
    return Promise.all([
      this.loadClan(tag, opts),
      this.loadClanWarStatus(tag, opts)
    ]).finally(function() {
      wx.stopPullDownRefresh();
    });
  },

  loadClan(tag, opts) {
    var options = opts || {};
    var self = this;
    return cocDomain.getClanFull(tag, {
      preferCache: !options.forceRefresh,
      backgroundRefresh: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var clanData = res.data || {};
      var clan = normalizeClanData(clanData);

      // 优先使用 getClan 返回的 memberList
      var directMembers = Array.isArray(clanData.memberList)
        ? clanData.memberList
        : [];

      if (directMembers.length > 0) {
        // 直接使用 memberList，成员头像按公共联赛图标规则处理
        var members = directMembers.map(function(item) { return normalizeMemberData(item); });
        sortMembers(members);
        members.forEach(function(item, index) {
          item.rankNo = index + 1;
        });

        self.setData({
          clan: clan,
          clanBadgeUrl: clan.badgeUrl,
          members: members,
          loading: false
        }, function() {
          self._rebuildActivityView();
        });

        self.loadWarLog(tag, options);
        self.loadCapitalRaid(tag, options);
      } else {
        // fallback: 调用 getMembers
        self.setData({ clan: clan, clanBadgeUrl: clan.badgeUrl });
        self.loadMembers(tag, options);
      }
    }).catch(function() {
      self.setData({ clan: null, members: [], loading: false, error: '网络请求失败' });
    });
  },

  loadMembers(tag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getClanMembers(tag, {
      preferCache: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var clanData = res.data;
      if (!clanData) {
        self.setData({ loading: false });
        return;
      }
      var items = clanData.items || [];
      var members = items.map(function(item) { return normalizeMemberData(item); });
      sortMembers(members);
      members.forEach(function(item, index) {
        item.rankNo = index + 1;
      });
      self.setData({ members: members, loading: false }, function() {
        self._rebuildActivityView();
      });
    }).catch(function() {
      self.setData({ loading: false });
    });
  },

  onShareAppMessage() {
    const clan = this.data.clan;
    var title = clan ? `${clan.name} - 部落详情` : 'COC部落详情';
    var imageUrl = '';

    if (this.shareCardData && this.shareCardData.imageUrl) {
      title = '部落联赛 MVP：' + (this.shareCardData.mvp ? this.shareCardData.mvp.name : (clan ? clan.name : '部落冲突'));
      imageUrl = this.shareCardData.imageUrl;
    }

    return {
      title: title,
      path: `/pages/clan/detail/detail?tag=${encodeURIComponent(clan ? clan.tag : '')}`,
      imageUrl: imageUrl
    };
  },

  toggleMembersCollapse() {
    haptics.tap();
    this.setData({ collapseMembers: !this.data.collapseMembers });
  },

  toggleActivityCollapse() {
    haptics.tap();
    this.setData({ collapseActivity: !this.data.collapseActivity });
  },

  onSortActivity(e) {
    var sort = e.currentTarget.dataset.sort;
    if (!sort || sort === this.data.activitySort) return;
    haptics.tap();
    this.setData({ activitySort: sort }, this._rebuildActivityView.bind(this));
  },

  _rebuildActivityView() {
    var members = this.data.members || [];
    if (!members.length) return;
    var seasons = this.data.capitalSeasons || [];
    var latestRaid = seasons[0] || null;
    var raidMap = {};
    if (latestRaid && Array.isArray(latestRaid.members)) {
      latestRaid.members.forEach(function(rm) {
        if (rm && rm.tag) {
          raidMap[rm.tag] = {
            loot: Number(rm.capitalResourcesLooted) || 0,
            attacks: Number(rm.attacks) || 0,
            limit: (Number(rm.attackLimit) || 5) + (Number(rm.bonusAttackLimit) || 1)
          };
        }
      });
    }

    var highCount = 0;
    var lowCount = 0;
    var totalDonations = 0;
    var list = members.map(function(m) {
      var don = Number(m.donations) || 0;
      var rec = Number(m.donationsReceived) || 0;
      totalDonations += don;
      var ratio = rec > 0 ? (don / rec) : (don > 0 ? 99 : 0);
      var ratioText = rec > 0 ? ratio.toFixed(1) : (don > 0 ? '∞' : '0.0');
      var raid = raidMap[m.tag] || { loot: 0, attacks: 0, limit: 6 };
      var score = Math.round(don / 80 + raid.loot / 1200 + raid.attacks * 5);
      var level = score >= 35 ? 'high' : (score >= 12 ? 'normal' : 'low');
      if (level === 'high') highCount++;
      if (level === 'low') lowCount++;
      return {
        tag: m.tag,
        name: m.name,
        townHallLevel: m.townHallLevel || 0,
        donations: don,
        donationsReceived: rec,
        ratio: ratio,
        ratioText: ratioText,
        raidLoot: raid.loot,
        raidLootText: raid.loot >= 1000 ? (raid.loot / 1000).toFixed(1) + 'k' : String(raid.loot),
        raidAttacks: raid.attacks,
        raidLimit: raid.limit,
        score: score,
        level: level,
        levelText: level === 'high' ? '高活跃' : (level === 'normal' ? '正常' : '低活跃')
      };
    });

    var sort = this.data.activitySort || 'score';
    list.sort(function(a, b) {
      if (sort === 'donations') return b.donations - a.donations || b.score - a.score;
      if (sort === 'ratio') return b.ratio - a.ratio || b.donations - a.donations;
      if (sort === 'raid') return b.raidLoot - a.raidLoot || b.raidAttacks - a.raidAttacks;
      return b.score - a.score || b.donations - a.donations;
    });

    this.setData({
      activityList: list,
      activitySummary: {
        highCount: highCount,
        lowCount: lowCount,
        totalDonationsText: totalDonations.toLocaleString('en-US'),
        hasRaid: !!latestRaid
      }
    });
  },

  async loadClanWarStatus(clanTag, opts) {
    const requestTag = clanTag;
    this._warStatusTag = requestTag;
    const status = await warStatus.getClanWarStatus(requestTag, {
      forceRefresh: !!(opts && opts.forceRefresh)
    });
    if (this._warStatusTag === requestTag) {
      this.setData({ clanWarStatus: status });
    }
  },

  goClanWarStatus() {
    const status = this.data.clanWarStatus;
    if (status === 'cwl') {
      wx.navigateTo({ url: `/pages/league/stats/stats?tag=${encodeURIComponent(this.data.clanTag)}` });
    } else if (status === 'war') {
      wx.navigateTo({ url: `/pages/currentwar/index/index?tag=${encodeURIComponent(this.data.clanTag)}` });
    }
  },

  loadWarLog(clanTag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getWarLog(clanTag, {
      limit: 10,
      preferCache: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var data = res.data;
      // null data typically means private war log or API error
      if (!data) {
        self.setData({ warLog: [], warLogPrivate: true });
        return;
      }
      var log = data.items || [];
      var formattedLog = log.map(function(item) {
        var ts = item.teamSize || 0;
        var resultClass = item.result === 'win' ? 'result-win' : (item.result === 'lose' || item.result === 'lost') ? 'result-lose' : 'result-tie';
        var endTimeText = self.formatCocTime(item.endTime);
        return {
          ...item,
          resultText: self.formatWarResult(item.result),
          resultClass: resultClass,
          teamSizeText: ts + 'v' + ts,
          endTimeText: endTimeText,
          endTimeShortText: self._shortTime(endTimeText),
          opponentName: (item.opponent && item.opponent.name) || '未知',
          scoreText: ((item.clan && item.clan.stars) || 0) + ' - ' + ((item.opponent && item.opponent.stars) || 0),
          destructionText: ((item.clan && item.clan.destructionPercentage) || 0) + '% - ' + ((item.opponent && item.opponent.destructionPercentage) || 0) + '%',
        };
      });
      self.setData({ warLog: formattedLog, warLogPrivate: false });
    }).catch(function() {
      // Most common failure reason: private war log
      self.setData({ warLog: [], warLogPrivate: true });
    });
  },

  loadCapitalRaid(clanTag, opts) {
    var options = opts || {};
    var self = this;
    cocDomain.getCapitalRaid(clanTag, {
      limit: 10,
      preferCache: !options.forceRefresh,
      forceRefresh: !!options.forceRefresh
    }).then(function(res) {
      var data = res.data;
      if (!data) return;
      var items = (data.items || []).map(function(s) {
        var totalLoot = (s.members || []).reduce(function(sum, m) { return sum + (m.capitalResourcesLooted || 0); }, 0);
        var mvp = null;
        (s.members || []).forEach(function(m) {
          if (!mvp || (m.capitalResourcesLooted || 0) > (mvp.capitalResourcesLooted || 0)) {
            mvp = m;
          }
        });
        var stateMap = { 'ongoing': '进行中', 'ended': '已结束', 'preparing': '准备中' };
        var stateText = stateMap[s.state] || s.state;
        var startDate = s.startTime ? (s.startTime.substring(0, 4) + '-' + s.startTime.substring(4, 6) + '-' + s.startTime.substring(6, 8)) : '';
        var endDate = s.endTime ? (s.endTime.substring(0, 4) + '-' + s.endTime.substring(4, 6) + '-' + s.endTime.substring(6, 8)) : '';
        return {
          ...s,
          totalLoot: totalLoot,
          mvp: mvp,
          stateText: stateText,
          startDate: startDate,
          endDate: endDate,
          totalLootText: totalLoot.toLocaleString('en-US'),
          mvpLootText: mvp ? (mvp.capitalResourcesLooted || 0).toLocaleString('en-US') : '0',
          membersFormatted: (s.members || []).map(function(m) {
            return {
              ...m,
              lootText: (m.capitalResourcesLooted || 0).toLocaleString('en-US')
            };
          })
        };
      });
      self.setData({ capitalSeasons: items }, function() {
        self._rebuildActivityView();
      });
    }).catch(function() {
      // silently ignore capital raid errors
    });
  },

  toggleWarLogCollapse() {
    this.setData({ collapseWarLog: !this.data.collapseWarLog });
  },

  toggleCapitalCollapse() {
    this.setData({ collapseCapital: !this.data.collapseCapital });
  },

  toggleCapitalExpand(e) {
    const idx = e.currentTarget.dataset.index;
    this.setData({ expandedCapitalIndex: this.data.expandedCapitalIndex === idx ? -1 : idx });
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

  });

// ========== 工具函数 ==========

function formatNumber(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString ? n.toLocaleString('en-US') : String(n);
}

function getClanBadgeUrl(clan) {
  if (!clan || !clan.badgeUrls) return '';
  return clan.badgeUrls.large || clan.badgeUrls.medium || clan.badgeUrls.small || '';
}

function formatClanType(type) {
  if (type === 'open') return '自由加入';
  if (type === 'inviteOnly') return '需要邀请';
  if (type === 'closed') return '不可加入';
  return type || '';
}

function formatRole(role) {
  if (role === 'leader') return '首领';
  if (role === 'coLeader') return '副首领';
  if (role === 'admin') return '长老';
  return '成员';
}

function formatWarFrequency(freq) {
  const map = {
    'always': '随时开战',
    'moreThanOncePerWeek': '每周多次',
    'oncePerWeek': '每周一次',
    'lessThanOncePerWeek': '偶尔开战',
    'never': '从不开战'
  };
  return map[freq] || freq || '未设置';
}

const ROLE_ORDER = { leader: 0, coLeader: 1, admin: 2, member: 3 };

const LEAGUE_MAP = {
  'Unranked': '未排名',
  'Bronze League III': '铜杯 III',
  'Bronze League II': '铜杯 II',
  'Bronze League I': '铜杯 I',
  'Silver League III': '银杯 III',
  'Silver League II': '银杯 II',
  'Silver League I': '银杯 I',
  'Gold League III': '金杯 III',
  'Gold League II': '金杯 II',
  'Gold League I': '金杯 I',
  'Crystal League III': '水晶杯 III',
  'Crystal League II': '水晶杯 II',
  'Crystal League I': '水晶杯 I',
  'Master League III': '大师杯 III',
  'Master League II': '大师杯 II',
  'Master League I': '大师杯 I',
  'Champion League III': '冠军杯 III',
  'Champion League II': '冠军杯 II',
  'Champion League I': '冠军杯 I',
  'Titan League III': '泰坦杯 III',
  'Titan League II': '泰坦杯 II',
  'Titan League I': '泰坦杯 I',
  'Legend League': '传奇杯'
};

function formatLeagueName(name) {
  if (!name) return '未排名';
  return LEAGUE_MAP[name] || name;
}

const LOCATION_MAP = {
  'International': '国际',
  'China': '中国',
  'Japan': '日本',
  'South Korea': '韩国',
  'United States': '美国',
  'United Kingdom': '英国',
  'Germany': '德国',
  'France': '法国',
  'Italy': '意大利',
  'Spain': '西班牙',
  'Russia': '俄罗斯',
  'Brazil': '巴西',
  'India': '印度',
  'Canada': '加拿大',
  'Australia': '澳大利亚',
  'Vietnam': '越南',
  'Indonesia': '印度尼西亚',
  'Philippines': '菲律宾',
  'Thailand': '泰国',
  'Malaysia': '马来西亚',
  'Singapore': '新加坡',
  'Taiwan': '中国台湾',
  'Hong Kong': '中国香港',
  'Macau': '中国澳门',
  'Cuba': '古巴',
  'Mexico': '墨西哥',
  'Argentina': '阿根廷',
  'Colombia': '哥伦比亚',
  'Egypt': '埃及',
  'Turkey': '土耳其',
  'Iran': '伊朗',
  'Saudi Arabia': '沙特阿拉伯',
  'United Arab Emirates': '阿联酋'
};

function formatLocationName(name) {
  if (!name) return '';
  return LOCATION_MAP[name] || name;
}

function normalizeClanData(clan) {
  if (!clan) return null;
  return {
    ...clan,
    badgeUrl: getClanBadgeUrl(clan),
    warLeagueNameText: clan.warLeague && clan.warLeague.name ? formatLeagueName(clan.warLeague.name) : '未排名',
    typeText: formatClanType(clan.type),
    warFrequencyText: formatWarFrequency(clan.warFrequency),
    locationName: clan.location && clan.location.name ? formatLocationName(clan.location.name) : '',
    membersText: formatNumber(clan.members || 0),
    pointsText: formatNumber(clan.clanPoints || 0),
    versusPointsText: formatNumber(clan.clanBuilderBasePoints || 0),
    requiredTrophiesText: formatNumber(clan.requiredTrophies || 0),
    warWinsText: formatNumber(clan.warWins || 0),
    capitalHallLevel: clan.clanCapital && clan.clanCapital.capitalHallLevel ? clan.clanCapital.capitalHallLevel : 0,
    capitalPoints: clan.clanCapitalPoints || 0,
    capitalLeagueName: clan.capitalLeague && clan.capitalLeague.name ? formatLeagueName(clan.capitalLeague.name) : '未排名'
  };
}

// 成员头像：优先 leagueTier，其次 league
function getMemberAvatarIcon(member) {
  return iconService.getLeagueTierIcon(member);
}

function normalizeMemberData(member) {
  const avatarIconUrl = getMemberAvatarIcon(member);
  const leagueName = member.league && member.league.name ? formatLeagueName(member.league.name) : '未排名';
  const leagueTierName = member.leagueTier && member.leagueTier.name ? formatLeagueName(member.leagueTier.name) : '';

  return {
    ...member,
    rankNo: 0,
    roleText: formatRole(member.role),
    avatarIconUrl,
    hasLeagueIcon: !!avatarIconUrl,
    leagueNameText: leagueName,
    leagueTierNameText: leagueTierName,
    trophiesText: formatNumber(member.trophies || 0),
    donationsText: formatNumber(member.donations || 0),
    donationsReceivedText: formatNumber(member.donationsReceived || 0)
  };
}

function sortMembers(members) {
  members.sort((a, b) => {
    const r = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
    if (r !== 0) return r;
    return (b.trophies || 0) - (a.trophies || 0);
  });
}
