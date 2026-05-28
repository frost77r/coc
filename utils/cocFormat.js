// utils/cocFormat.js
// Clash of Clans 通用格式化工具

function formatRole(role) {
  const map = { leader: '首领', coLeader: '副首领', admin: '长老', member: '成员' };
  return map[role] || role || '未知';
}

function formatWarPreference(wp) {
  return wp === 'in' ? '参战' : wp === 'out' ? '不参战' : wp || '未知';
}

function formatWarState(state) {
  const map = {
    notInWar: '未参战',
    preparation: '准备日',
    inWar: '战争日',
    warEnded: '已结束'
  };
  return map[state] || state || '未知';
}

function formatWarResult(result) {
  const map = { win: '胜利', lose: '失败', tie: '平局', '': '未结束' };
  return map[result] || result || '未知';
}

function formatCocTime(cocTime) {
  if (!cocTime) return '';
  // Clash API 时间格式: 20260528T120000.000Z
  const s = String(cocTime).replace(/(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2}).*/, '$1-$2-$3 $4:$5:$6');
  return s;
}

function getProgress(value, target) {
  if (!target || target <= 0) return 0;
  return Math.min(Math.round((value / target) * 100), 100);
}

function isMaxed(item) {
  return (item.level || 0) >= (item.maxLevel || 0);
}

function groupByVillage(list) {
  const result = { home: [], builderBase: [] };
  (list || []).forEach(item => {
    const key = item.village === 'builderBase' ? 'builderBase' : 'home';
    result[key].push(item);
  });
  return result;
}

function getClanBadgeUrl(clan) {
  if (!clan || !clan.badgeUrls) return '';
  return clan.badgeUrls.medium || clan.badgeUrls.small || clan.badgeUrls.large || '';
}

function getLeagueIcon(obj) {
  if (!obj || !obj.league || !obj.league.iconUrls) return '';
  return obj.league.iconUrls.small || obj.league.iconUrls.medium || obj.league.iconUrls.tiny || '';
}

function getLeagueTierIcon(obj) {
  if (!obj || !obj.leagueTier || !obj.leagueTier.iconUrls) return '';
  return obj.leagueTier.iconUrls.small || obj.leagueTier.iconUrls.large || '';
}

function maskOpenid(openid) {
  if (!openid || openid.length < 10) return openid || '';
  return openid.substring(0, 6) + '****' + openid.substring(openid.length - 4);
}

module.exports = {
  formatRole,
  formatWarPreference,
  formatWarState,
  formatWarResult,
  formatCocTime,
  getProgress,
  isMaxed,
  groupByVillage,
  getClanBadgeUrl,
  getLeagueIcon,
  getLeagueTierIcon,
  maskOpenid
};
