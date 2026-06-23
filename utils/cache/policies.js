/**
 * 统一 TTL 策略
 */

var MIN = 60 * 1000;
var HOUR = 60 * MIN;
var DAY = 24 * HOUR;

module.exports = {
  MIN: MIN,
  HOUR: HOUR,
  DAY: DAY,

  group: {
    list: 5 * MIN,
    detail: 3 * MIN,
    members: 2 * MIN,
    clans: 5 * MIN,
    requests: 1 * MIN,
    search: 1 * MIN
  },

  league: {
    setup: 30 * 1000,
    openEvent: 30 * 1000,
    events: 1 * MIN,
    event: 1 * MIN,
    signups: 30 * 1000,
    roster: 30 * 1000,
    mySignup: 30 * 1000,
    mySignups: 30 * 1000,
    stats: 2 * MIN
  },

  binding: {
    players: 2 * MIN,
    clans: 2 * MIN
  },

  coc: {
    playerFull: 30 * MIN,
    playerBattleLog: 2 * MIN,
    playerLeagueHistory: 12 * HOUR,
    clanFull: 10 * MIN,
    clanMembers: 5 * MIN,
    currentWar: 60 * 1000,
    warLog: 10 * MIN,
    capitalRaid: 10 * MIN,
    leagueGroup: 2 * MIN,
    leagueWarLive: 60 * 1000,
    leagueWarEnded: DAY,
    locations: DAY,
    labels: DAY,
    goldPass: 6 * HOUR
  },

  ranking: {
    list: 2 * MIN
  },

  search: {
    result: 1 * MIN
  },

  legend: {
    dailyReportCurrent: 1 * MIN,
    dailyReportPrevious: 10 * MIN,
    dailyReportHistory: DAY
  },

  misc: {
    iconManifest: DAY
  }
};
