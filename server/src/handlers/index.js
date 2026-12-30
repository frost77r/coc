'use strict';
/**
 * 12 个原云函数的 handler 注册表。
 * ctx = { action, data, openid }，data 为扁平入参 {action, ...字段}，openid 来自自发 token。
 * 本阶段：cocApiService 全量实现；12 个 health 全实现；
 * 其余已知 action 返回 501，未知 action 返回原形态 {ok:false,message:'未知 action: x'}；
 * 需 OPENID 的 action 无 token 返回 401（原云函数靠 getWXContext 自动注入，无此形态，迁移新增）。
 */
const { cocApiService } = require('./cocApiService');
const { userService } = require('./userService');
const { accountService } = require('./accountService');
const { clanService } = require('./clanService');
const { signupService } = require('./signupService');
const { groupService } = require('./groupService');
const { leagueService } = require('./leagueService');
const { adminService } = require('./adminService');
const { leagueBattleService } = require('./leagueBattleService');
const { rankService } = require('./rankService');
const { cacheWarmService } = require('./cacheWarmService');
const { cwlReportService } = require('./cwlReportService');
const { toolboxService } = require('./toolboxService');
const { metaArmyService } = require('./metaArmyService');
const { newsService } = require('./newsService');
const { reminderService } = require('./reminderService');
const { warMonitorService } = require('./warMonitorService');
const config = require('../config');

// 各函数已知 action（第二阶段盘点，含 health；原无 health 的 4 个也补 health）
const ACTIONS = {
  accountService: ['bindPlayer', 'listPlayers', 'setDefaultPlayer', 'removePlayer', 'syncPlayer', 'getPlayerFull', 'getPlayerBindingStatus', 'getPlayerSnapshots', 'health'],
  adminService: ['checkAdmin', 'listSignups', 'health'],
  cacheWarmService: ['warmHotData', 'health'],
  clanService: ['bindClan', 'followClan', 'listClans', 'setDefaultClan', 'removeClan', 'syncClan', 'health'],
  cwlReportService: ['getCwlReportStatus', 'generateCWLReport', 'generateCWLPowerRanking', 'generateCWLShareCard', 'health'],
  groupService: ['createGroup', 'listMyGroups', 'getGroupDetail', 'addGroupMember', 'updateMemberRole', 'transferLeader', 'removeGroupMember', 'addGroupClan', 'updateGroupClanType', 'removeGroupClan', 'createGroupInvite', 'getInviteInfo', 'acceptGroupInvite', 'updateMyGroupProfile', 'searchGroupByTag', 'joinGroupByTag', 'listJoinRequests', 'handleJoinRequest', 'updateGroupJoinSettings', 'leaveGroup', 'updateGroup', 'health'],
  leagueBattleService: ['getLeagueRankBattleOverview', 'getPlayerRankBattleOverview', 'health'],
  leagueService: ['createEvent', 'updateEvent', 'openEvent', 'closeEvent', 'archiveEvent', 'listOpenEvents', 'getEvent', 'listMyManagedEvents', 'listEventSignups', 'reviewSignup', 'assignClan', 'unassignClan', 'getLeagueSetupStatus', 'openMonthlyLeague', 'closeMonthlyLeague', 'getOpenMonthlyLeague', 'verifyJoinAccess', 'regenerateJoinCode', 'fetchClanForLeague', 'getSignupEntryForPlayer', 'getMySignupStatus', 'closeExpiredLeagueSignups', 'getSuggestedLeagueSeason', 'listNoteTemplates', 'saveNoteTemplate', 'deleteNoteTemplate', 'health'],
  rankService: ['syncRankLogs', 'health'],
  signupService: ['submitSignup', 'getMySignups', 'deleteSignup', 'health'],
  toolboxService: ['listArmies', 'saveArmy', 'deleteArmy', 'syncArmies', 'listLayouts', 'saveLayout', 'deleteLayout', 'syncLayouts', 'health'],
  metaArmyService: ['getHotArmies', 'syncHotArmies', 'health'],
  newsService: ['getNews', 'getNewsDetail', 'syncNews', 'health'],
  reminderService: ['getConfig', 'syncUpgrades', 'recordSubscription', 'togglePush', 'listMyReminders', 'dismissReminder', 'dispatchDueReminders', 'health'],
  warMonitorService: [
    'reportSnapshot', 'parseImages', 'getLatest', 'listSnapshots', 'listAlerts',
    'listMyMonitorOverview', 'createDevice', 'updateDevice', 'rotateDeviceToken', 'deleteDevice',
    'bindMonitorClan', 'updateMonitorClan', 'removeMonitorClan', 'joinClanByCode', 'leaveMonitorClan',
    'reportClanRoster', 'reportWarLog', 'reportCwlSeason', 'reportCapitalRaid', 'reportRankings',
    'getClanBundle', 'getWarArchive', 'getCwlSeason', 'getCapitalRaid', 'getRankings',
    'health',
  ],
  userService: ['getProfile', 'updateProfile', 'getLoginState', 'health'],
};

// 匿名可达 action（盘点结论）；未列出的函数/action 均需登录。health 全部匿名。
const ANON = {
  cacheWarmService: ['health'], // warmHotData 迁移后只允许内部触发，不再匿名开放
  cwlReportService: ['health'],
  leagueBattleService: ['health'],
  leagueService: ['listOpenEvents', 'getEvent', 'getOpenMonthlyLeague', 'verifyJoinAccess', 'fetchClanForLeague', 'health'],
  metaArmyService: ['getHotArmies', 'health'],
  newsService: ['getNews', 'getNewsDetail', 'health'],
  reminderService: ['getConfig', 'health'],
  warMonitorService: [
    'reportSnapshot', 'parseImages',
    'reportClanRoster', 'reportWarLog', 'reportCwlSeason', 'reportCapitalRaid', 'reportRankings',
    'getRankings', 'health',
  ],
};

function healthOf(name) {
  return {
    ok: true,
    service: name,
    proxyEnabled: !!config.cocProxyBaseUrl,
    proxyBaseLength: config.cocProxyBaseUrl.length,
  };
}

function makeStub(name) {
  return async (ctx) => {
    const action = ctx.action;
    if (action === 'health') return healthOf(name);
    const anon = (ANON[name] || []).includes(action);
    if (!anon && !ctx.openid) {
      const err = new Error('未登录或登录已过期');
      err.status = 401;
      throw err;
    }
    if (!ACTIONS[name].includes(action)) {
      return { ok: false, message: `未知 action: ${action}` };
    }
    const err = new Error('尚未迁移');
    err.status = 501;
    throw err;
  };
}

const handlers = {
  cocApiService,
  userService,
  accountService,
  clanService,
  signupService,
  groupService,
  leagueService,
  adminService,
  leagueBattleService,
  rankService,
  cacheWarmService,
  cwlReportService,
  toolboxService,
  metaArmyService,
  newsService,
  reminderService,
  warMonitorService,
};
for (const name of Object.keys(ACTIONS)) {
  if (!handlers[name]) handlers[name] = makeStub(name);
}

function isAnonymous(name, action) {
  return name === 'cocApiService' || action === 'health' || (ANON[name] || []).includes(action);
}

module.exports = { handlers, NAMES: Object.keys(handlers), ACTIONS, isAnonymous };
