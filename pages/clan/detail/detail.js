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

          // 浼樺厛浣跨敤 getClan 杩斿洖鐨?memberList
          const directMembers = Array.isArray(clanData.memberList)
            ? clanData.memberList
            : [];

          if (directMembers.length > 0) {
            // 鐩存帴浣跨敤 memberList锛屽浘鏍囨潵鑷?member.league.iconUrls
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
            // fallback: 璋冪敤 getMembers
            this.setData({ clan, clanBadgeUrl: clan.badgeUrl });
            this.loadMembers(tag);
          }
        } else {
          this.setData({ clan: null, members: [], loading: false, error: '鏈壘鍒伴儴钀戒俊鎭? });
        }
      },
      fail: () => {
        this.setData({ clan: null, members: [], loading: false, error: '缃戠粶璇锋眰澶辫触' });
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
      title: clan ? `${clan.name} - 閮ㄨ惤璇︽儏` : 'COC閮ㄨ惤璇︽儏',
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
      wx.showToast({ title: '褰撳墠鏈浜庨儴钀芥垬鎴栬仈璧涚姸鎬?, icon: 'none' });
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

// ========== 宸ュ叿鍑芥暟 ==========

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
  if (type === 'open') return '寮€鏀?;
  if (type === 'inviteOnly') return '浠呴個璇?;
  if (type === 'closed') return '鍏抽棴';
  return type || '';
}

function formatRole(role) {
  if (role === 'leader') return '棣栭';
  if (role === 'coLeader') return '鍓棰?;
  if (role === 'admin') return '闀胯€?;
  return '鎴愬憳';
}

function formatWarFrequency(freq) {
  const map = {
    'always': '鎬绘槸',
    'moreThanOncePerWeek': '姣忓懆澶氭',
    'oncePerWeek': '姣忓懆涓€娆?,
    'lessThanOncePerWeek': '鍋跺皵',
    'never': '浠庝笉'
  };
  return map[freq] || freq || '鏈缃?;
}

const ROLE_ORDER = { leader: 0, coLeader: 1, admin: 2, member: 3 };

const LEAGUE_MAP = {
  'Unranked': '鏈帓鍚?,
  'Bronze League III': '閾滄澂 III',
  'Bronze League II': '閾滄澂 II',
  'Bronze League I': '閾滄澂 I',
  'Silver League III': '閾舵澂 III',
  'Silver League II': '閾舵澂 II',
  'Silver League I': '閾舵澂 I',
  'Gold League III': '閲戞澂 III',
  'Gold League II': '閲戞澂 II',
  'Gold League I': '閲戞澂 I',
  'Crystal League III': '姘存櫠鏉?III',
  'Crystal League II': '姘存櫠鏉?II',
  'Crystal League I': '姘存櫠鏉?I',
  'Master League III': '澶у笀鏉?III',
  'Master League II': '澶у笀鏉?II',
  'Master League I': '澶у笀鏉?I',
  'Champion League III': '鍐犲啗鏉?III',
  'Champion League II': '鍐犲啗鏉?II',
  'Champion League I': '鍐犲啗鏉?I',
  'Titan League III': '娉板潶鏉?III',
  'Titan League II': '娉板潶鏉?II',
  'Titan League I': '娉板潶鏉?I',
  'Legend League': '浼犲鏉?
};

function formatLeagueName(name) {
  if (!name) return '鏈帓鍚?;
  return LEAGUE_MAP[name] || name;
}

const LOCATION_MAP = {
  'International': '鍥介檯',
  'China': '涓浗',
  'Japan': '鏃ユ湰',
  'South Korea': '闊╁浗',
  'United States': '缇庡浗',
  'United Kingdom': '鑻卞浗',
  'Germany': '寰峰浗',
  'France': '娉曞浗',
  'Italy': '鎰忓ぇ鍒?,
  'Spain': '瑗跨彮鐗?,
  'Russia': '淇勭綏鏂?,
  'Brazil': '宸磋タ',
  'India': '鍗板害',
  'Canada': '鍔犳嬁澶?,
  'Australia': '婢冲ぇ鍒╀簹',
  'Vietnam': '瓒婂崡',
  'Indonesia': '鍗板害灏艰タ浜?,
  'Philippines': '鑿插緥瀹?,
  'Thailand': '娉板浗',
  'Malaysia': '椹潵瑗夸簹',
  'Singapore': '鏂板姞鍧?,
  'Taiwan': '涓浗鍙版咕',
  'Hong Kong': '涓浗棣欐腐',
  'Macau': '涓浗婢抽棬',
  'Cuba': '鍙ゅ反',
  'Mexico': '澧ㄨタ鍝?,
  'Argentina': '闃挎牴寤?,
  'Colombia': '鍝ヤ鸡姣斾簹',
  'Egypt': '鍩冨強',
  'Turkey': '鍦熻€冲叾',
  'Iran': '浼婃湕',
  'Saudi Arabia': '娌欑壒闃挎媺浼?,
  'United Arab Emirates': '闃胯仈閰?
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
    warLeagueNameText: clan.warLeague && clan.warLeague.name ? formatLeagueName(clan.warLeague.name) : '鏈帓鍚?,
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

// 鎴愬憳澶村儚锛氫紭鍏?leagueTier锛屽叾娆?league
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
  const leagueName = member.league && member.league.name ? formatLeagueName(member.league.name) : '鏈帓鍚?;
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

