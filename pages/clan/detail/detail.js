Page({
  data: {
    clan: null,
    members: [],
    loading: true,
    error: ''
  },

  onLoad(options) {
    if (options.tag) {
      const tag = decodeURIComponent(options.tag);
      this.loadClan(tag);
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
              members,
              loading: false
            });
          } else {
            // fallback: 调用 getMembers
            this.setData({ clan });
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

function normalizeClanData(clan) {
  if (!clan) return null;
  return {
    ...clan,
    badgeUrl: getClanBadgeUrl(clan),
    warLeagueNameText: clan.warLeague && clan.warLeague.name ? clan.warLeague.name : '未排名',
    typeText: formatClanType(clan.type),
    warFrequencyText: formatWarFrequency(clan.warFrequency),
    membersText: formatNumber(clan.members || 0),
    pointsText: formatNumber(clan.clanPoints || 0),
    versusPointsText: formatNumber(clan.clanBuilderBasePoints || 0),
    requiredTrophiesText: formatNumber(clan.requiredTrophies || 0),
    warWinsText: formatNumber(clan.warWins || 0)
  };
}

// 获取成员当前联赛图标
function getLeagueIconUrl(member) {
  const iconUrls = member && member.league && member.league.iconUrls
    ? member.league.iconUrls
    : null;

  if (!iconUrls) return '';

  // 优先 medium，其次 small，其次 tiny
  return iconUrls.medium || iconUrls.small || iconUrls.tiny || '';
}

function normalizeMemberData(member) {
  const leagueIconUrl = getLeagueIconUrl(member);
  const leagueName = member.league && member.league.name ? member.league.name : '';

  return {
    ...member,
    rankNo: 0,
    roleText: formatRole(member.role),
    leagueIconUrl,
    hasLeagueIcon: !!leagueIconUrl,
    leagueNameText: leagueName,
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
