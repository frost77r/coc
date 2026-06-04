Page({
  data: {
    clan: null,
    members: [],
    loading: true,
    error: '',
    clanWarStatus: 'none',
    collapseMembers: false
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
    if (status === 'none') {
      wx.showToast({ title: '当前未处于部落战或联赛状态', icon: 'none' });
      return;
    }
    
    // Set selectedClanTag so that target pages know which clan to load
    wx.setStorageSync('selectedClanTag', this.data.clanTag);
    
    if (status === 'cwl') {
      wx.navigateTo({ url: '/pages/league/stats/stats' });
    } else if (status === 'war') {
      wx.navigateTo({ url: '/pages/currentwar/index/index' });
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
    warWinsText: formatNumber(clan.warWins || 0)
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
