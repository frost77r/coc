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
    capitalSeasons: [],
    collapseCapital: true,
    expandedCapitalIndex: -1
  },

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

  loadClan(tag) {
    this.setData({ loading: true, error: '' });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const clanData = res.result.data || {};
          const clan = normalizeClanData(clanData);

          // 优先使用 getClan 返回的 memberList
          const directMembers = Array.isArray(clanData.memberList)
            ? clanData.memberList
            : [];

          if (directMembers.length > 0) {
            // 直接使用 memberList，图标来自 member.league.iconUrls
            const members = directMembers.map(item => normalizeMemberData(item));
            sortMembers(members);
            members.forEach((item, index) => {
              item.rankNo = index + 1;
            });

            this.setData({
              clan,
              clanBadgeUrl: clan.badgeUrl,
              members,
              loading: false
            });

            this.loadWarLog(tag);
            this.loadCapitalRaid(tag);
          } else {
            // fallback: 调用 getMembers
            this.setData({ clan, clanBadgeUrl: clan.badgeUrl });
            this.loadMembers(tag);
          }
        } else {
          this.setData({ clan: null, members: [], loading: false, error: '未找到部落信息' });
        }
      },
      fail: () => {
        this.setData({ clan: null, members: [], loading: false, error: '网络请求失败' });
      }
    });
  },

  loadMembers(tag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getMembers', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const items = res.result.data.items || [];
          const members = items.map(item => normalizeMemberData(item));
          sortMembers(members);
          members.forEach((item, index) => {
            item.rankNo = index + 1;
          });
          this.setData({ members });
        }
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  onShareAppMessage() {
    const clan = this.data.clan;
    return {
      title: clan ? `${clan.name} - 部落详情` : 'COC部落详情',
      path: `/pages/clan/detail/detail?tag=${encodeURIComponent(clan ? clan.tag : '')}`
    };
  },

  toggleMembersCollapse() {
    this.setData({ collapseMembers: !this.data.collapseMembers });
  },

  loadClanWarStatus(clanTag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCurrentWar', tag: clanTag },
      success: (warRes) => {
        let isWar = false;
        if (warRes.result && warRes.result.ok && warRes.result.data && warRes.result.data.state && warRes.result.data.state !== 'notInWar') {
          isWar = true;
        }
        
        wx.cloud.callFunction({
          name: 'cocApiService',
          data: { action: 'getLeagueGroup', tag: clanTag },
          success: (cwlRes) => {
            let isCwl = false;
            if (cwlRes.result && cwlRes.result.ok && cwlRes.result.data && cwlRes.result.data.state && cwlRes.result.data.state !== 'notInWar') {
              isCwl = true;
            }
            
            if (isCwl) {
               this.setData({ clanWarStatus: 'cwl' });
            } else if (isWar) {
               this.setData({ clanWarStatus: 'war' });
            } else {
               this.setData({ clanWarStatus: 'none' });
            }
          }
        });
      }
    });
  },

  goClanWarStatus() {
    const status = this.data.clanWarStatus;
    if (status === 'cwl') {
      wx.navigateTo({ url: `/pages/league/stats/stats?tag=${encodeURIComponent(this.data.clanTag)}` });
    } else if (status === 'war') {
      wx.navigateTo({ url: `/pages/currentwar/index/index?tag=${encodeURIComponent(this.data.clanTag)}` });
    }
  },

  loadWarLog(clanTag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getWarLog', tag: clanTag, limit: 10 },
      success: (res) => {
        if (res.result && res.result.ok) {
          const log = res.result.data.items || [];
          const formattedLog = log.map(item => {
            const ts = item.teamSize || 0;
            const resultClass = item.result === 'win' ? 'result-win' : (item.result === 'lose' || item.result === 'lost') ? 'result-lose' : 'result-tie';
            const endTimeText = this.formatCocTime(item.endTime);
            return {
              ...item,
              resultText: this.formatWarResult(item.result),
              resultClass,
              teamSizeText: ts + 'v' + ts,
              endTimeText,
              endTimeShortText: this._shortTime(endTimeText),
              opponentName: (item.opponent && item.opponent.name) || '未知',
              scoreText: ((item.clan && item.clan.stars) || 0) + ' - ' + ((item.opponent && item.opponent.stars) || 0),
              destructionText: ((item.clan && item.clan.destructionPercentage) || 0) + '% - ' + ((item.opponent && item.opponent.destructionPercentage) || 0) + '%',
            };
          });
          this.setData({ warLog: formattedLog, warLogPrivate: false });
        } else if (res.result && res.result.reason === 'accessDenied.privateWarLog') {
          this.setData({ warLog: [], warLogPrivate: true });
        }
      }
    });
  },

  loadCapitalRaid(clanTag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getCapitalRaidSeasons', tag: clanTag, limit: 10 },
      success: (res) => {
        if (res.result && res.result.ok && res.result.data) {
          const items = (res.result.data.items || []).map(s => {
            const totalLoot = (s.members || []).reduce((sum, m) => sum + (m.capitalResourcesLooted || 0), 0);
            let mvp = null;
            (s.members || []).forEach(m => {
              if (!mvp || (m.capitalResourcesLooted || 0) > (mvp.capitalResourcesLooted || 0)) {
                mvp = m;
              }
            });
            const stateMap = { 'ongoing': '进行中', 'ended': '已结束', 'preparing': '准备中' };
            const stateText = stateMap[s.state] || s.state;
            const startDate = s.startTime ? (s.startTime.substring(0, 4) + '-' + s.startTime.substring(4, 6) + '-' + s.startTime.substring(6, 8)) : '';
            const endDate = s.endTime ? (s.endTime.substring(0, 4) + '-' + s.endTime.substring(4, 6) + '-' + s.endTime.substring(6, 8)) : '';
            return {
              ...s,
              totalLoot,
              mvp,
              stateText,
              startDate,
              endDate,
              totalLootText: totalLoot.toLocaleString('en-US'),
              mvpLootText: mvp ? (mvp.capitalResourcesLooted || 0).toLocaleString('en-US') : '0',
              membersFormatted: (s.members || []).map(m => ({
                ...m,
                lootText: (m.capitalResourcesLooted || 0).toLocaleString('en-US')
              }))
            };
          });
          this.setData({ capitalSeasons: items });
        }
      }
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
  }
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
  if (type === 'open') return '开放';
  if (type === 'inviteOnly') return '仅邀请';
  if (type === 'closed') return '关闭';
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
    'always': '总是',
    'moreThanOncePerWeek': '每周多次',
    'oncePerWeek': '每周一次',
    'lessThanOncePerWeek': '偶尔',
    'never': '从不'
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
  if (member.leagueTier && member.leagueTier.iconUrls) {
    return member.leagueTier.iconUrls.large || member.leagueTier.iconUrls.small || '';
  }
  if (member.league && member.league.iconUrls) {
    return member.league.iconUrls.medium || member.league.iconUrls.small || member.league.iconUrls.tiny || '';
  }
  return '';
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
