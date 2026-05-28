Page({
  data: {
    clan: null,
    members: [],
    loading: true
  },

  onLoad(options) {
    if (options.tag) {
      const tag = decodeURIComponent(options.tag);
      this.loadClan(tag);
    }
  },

  loadClan(tag) {
    this.setData({ loading: true });
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getClan', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          this.setData({ clan: normalizeClanData(res.result.data) });
          this.loadMembers(tag);
        } else {
          this.setData({ clan: null, loading: false });
        }
      },
      fail: () => {
        this.setData({ clan: null, loading: false });
      }
    });
  },

  loadMembers(tag) {
    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getMembers', tag: tag },
      success: (res) => {
        if (res.result && res.result.ok) {
          const members = (res.result.data.items || []).map(normalizeMemberData);
          sortMembers(members);
          this.setData({ members });
        }
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  }
});

// ========== 工具函数 ==========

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

const ROLE_ORDER = { leader: 0, coLeader: 1, admin: 2, member: 3 };

function normalizeClanData(clan) {
  if (!clan) return null;
  return {
    ...clan,
    badgeUrl: getClanBadgeUrl(clan),
    warLeagueNameText: clan.warLeague && clan.warLeague.name ? clan.warLeague.name : '',
    typeText: formatClanType(clan.type)
  };
}

function normalizeMemberData(member) {
  const leagueIconUrl = member.league && member.league.iconUrls
    ? (member.league.iconUrls.small || member.league.iconUrls.tiny || member.league.iconUrls.medium || '')
    : '';

  return {
    ...member,
    roleText: formatRole(member.role),
    leagueIconUrl,
    trophiesText: member.trophies || 0,
    donationsText: member.donations || 0,
    donationsReceivedText: member.donationsReceived || 0
  };
}

function sortMembers(members) {
  members.sort((a, b) => {
    const r = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
    if (r !== 0) return r;
    return (b.trophies || 0) - (a.trophies || 0);
  });
}
