/**
 * 统一缓存 key 生成
 * 所有 key 不含前缀，前缀由 core.js 统一添加
 */

function normalizeId(id) {
  return String(id || 'default')
    .replace(/^#/, 'TAG_')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toUpperCase();
}

module.exports = {
  normalizeId: normalizeId,

  // ========== Group ==========
  groupList: function() { return 'group:list'; },
  groupDetail: function(groupId) { return 'group:detail:' + normalizeId(groupId); },
  groupMembers: function(groupId) { return 'group:members:' + normalizeId(groupId); },
  groupClans: function(groupId) { return 'group:clans:' + normalizeId(groupId); },
  groupRequests: function(groupId) { return 'group:requests:' + normalizeId(groupId); },
  groupSearch: function(keyword) { return 'group:search:' + normalizeId(keyword); },

  // ========== League ==========
  leagueSetup: function(groupId) { return 'league:setup:' + normalizeId(groupId); },
  leagueOpenEvent: function(groupId) { return 'league:open:' + normalizeId(groupId); },
  leagueEvents: function(groupId) { return 'league:events:' + normalizeId(groupId); },
  leagueEvent: function(eventId) { return 'league:event:' + normalizeId(eventId); },
  leagueSignups: function(eventId) { return 'league:signups:' + normalizeId(eventId); },
  leagueRoster: function(eventId) { return 'league:roster:' + normalizeId(eventId); },
  leagueMySignup: function(eventId) { return 'league:mySignup:' + normalizeId(eventId); },
  leagueMySignups: function(eventId) { return 'league:mySignups:' + normalizeId(eventId); },
  leagueStats: function(clanTag) { return 'league:stats:' + normalizeId(clanTag); },

  // ========== Binding ==========
  bindingPlayers: function() { return 'binding:players'; },
  bindingClans: function() { return 'binding:clans'; },

  // ========== COC API ==========
  playerFull: function(tag) { return 'coc:playerFull:' + normalizeId(tag); },
  playerBattleLog: function(tag) { return 'coc:playerBattleLog:' + normalizeId(tag); },
  playerLeagueHistory: function(tag) { return 'coc:playerLeagueHistory:' + normalizeId(tag); },
  clanFull: function(tag) { return 'coc:clanFull:' + normalizeId(tag); },
  clanMembers: function(tag) { return 'coc:clanMembers:' + normalizeId(tag); },
  currentWar: function(tag) { return 'coc:currentWar:' + normalizeId(tag); },
  warLog: function(tag) { return 'coc:warLog:' + normalizeId(tag); },
  capitalRaid: function(tag) { return 'coc:capitalRaid:' + normalizeId(tag); },
  leagueGroup: function(tag) { return 'coc:leagueGroup:' + normalizeId(tag); },
  leagueWar: function(warTag) { return 'coc:leagueWar:' + normalizeId(warTag); },
  locations: function() { return 'coc:locations'; },
  clanLabels: function() { return 'coc:clanLabels'; },
  playerLabels: function() { return 'coc:playerLabels'; },
  goldPass: function() { return 'coc:goldPass'; },

  // ========== Ranking/Search/Tools ==========
  ranking: function(paramsKey) { return 'ranking:' + normalizeId(paramsKey); },
  searchResult: function(keyword) { return 'search:' + normalizeId(keyword); },
  compareResult: function(paramsKey) { return 'compare:' + normalizeId(paramsKey); },
  achievements: function(playerTag) { return 'achievement:' + normalizeId(playerTag); },
  homeworld: function(playerTag) { return 'homeworld:' + normalizeId(playerTag); },
  builder: function(playerTag) { return 'builder:' + normalizeId(playerTag); },

  // ========== Legend Daily Report ==========
  legendDailyReport: function(playerTag, date) {
    return 'rank:legendDailyReport:v1:' + normalizeId(playerTag) + ':' + date;
  },

  // ========== Misc ==========
  iconManifest: function() { return 'misc:iconManifest'; }
};
