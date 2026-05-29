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

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseCocTime(cocTime) {
  if (!cocTime) return null;
  const str = String(cocTime);
  const match = str.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return null;

  const [, y, mo, d, h, mi, s] = match;
  return new Date(Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  ));
}

function formatCocTime(cocTime) {
  const date = parseCocTime(cocTime);
  if (!date) return '';

  // 转北京时间 UTC+8
  const bj = new Date(date.getTime() + 8 * 60 * 60 * 1000);

  return `${bj.getUTCFullYear()}-${pad2(bj.getUTCMonth() + 1)}-${pad2(bj.getUTCDate())} ${pad2(bj.getUTCHours())}:${pad2(bj.getUTCMinutes())}:${pad2(bj.getUTCSeconds())}`;
}

function formatCocTimeShort(cocTime) {
  const date = parseCocTime(cocTime);
  if (!date) return '';

  const bj = new Date(date.getTime() + 8 * 60 * 60 * 1000);

  return `${pad2(bj.getUTCMonth() + 1)}-${pad2(bj.getUTCDate())} ${pad2(bj.getUTCHours())}:${pad2(bj.getUTCMinutes())}`;
}

function getCocTimeMs(cocTime) {
  const date = parseCocTime(cocTime);
  return date ? date.getTime() : 0;
}

function formatDuration(ms) {
  const safe = Math.max(0, Number(ms) || 0);
  const totalSeconds = Math.floor(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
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
  parseCocTime,
  formatCocTime,
  formatCocTimeShort,
  getCocTimeMs,
  formatDuration,
  getProgress,
  isMaxed,
  groupByVillage,
  getClanBadgeUrl,
  getLeagueIcon,
  getLeagueTierIcon,
  maskOpenid
};
