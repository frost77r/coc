/**
 * Clash of Clans API 中文映射工具
 * 统一处理英文字段和值的中文展示
 */

// ===== 格式化函数 =====

function formatRole(role) {
  const map = { leader: '首领', coLeader: '副首领', admin: '长老', member: '成员' };
  return map[role] || '未知';
}

function formatWarPreference(value) {
  const map = { in: '参战', out: '不参战' };
  return map[value] || '未设置';
}

function formatWarState(state) {
  const map = {
    notInWar: '未开战',
    preparation: '准备日',
    inWar: '战斗日',
    warEnded: '已结束',
    ended: '已结束'
  };
  return map[state] || '未知状态';
}

function formatWarResult(result) {
  const map = { win: '胜利', lose: '失败', lost: '失败', tie: '平局' };
  return map[result] || '未知';
}

function formatClanType(type) {
  const map = { open: '任何人可加入', inviteOnly: '需要邀请', closed: '关闭' };
  return map[type] || '未知';
}

function formatWarFrequency(value) {
  const map = {
    always: '总是',
    moreThanOncePerWeek: '每周多次',
    oncePerWeek: '每周一次',
    lessThanOncePerWeek: '少于每周一次',
    never: '从不',
    unknown: '未设置'
  };
  return map[value] || '未设置';
}

function formatVillage(value) {
  const map = { home: '主村', builderBase: '建筑大师基地', clanCapital: '部落都城' };
  return map[value] || '未知';
}

function formatLeagueGroupState(state) {
  const map = {
    notInWar: '未进行',
    preparation: '准备中',
    inWar: '进行中',
    warEnded: '已结束',
    ended: '已结束'
  };
  return map[state] || '暂无部落联赛';
}

function formatApiReason(reason) {
  const map = {
    'accessDenied.privateWarLog': '该部落战争日志未公开',
    notFound: '当前没有数据',
    currentWarNotFound: '当前没有进行中的部落战',
    leagueGroupNotFound: '当前没有进行中的部落联赛',
    accessDenied: '访问被拒绝',
    invalidAuthorization: 'API Key 无效',
    invalidIp: 'API Key 绑定 IP 不一致',
    'accessDenied.invalidIp': 'API Key 绑定 IP 不一致'
  };
  return map[reason] || reason || '未知错误';
}

function formatBoolean(value, trueText = '是', falseText = '否') {
  if (value === true) return trueText;
  if (value === false) return falseText;
  return '未知';
}

function formatNumber(value) {
  if (value === null || value === undefined) return '0';
  return Number(value).toLocaleString('en-US');
}

function formatPercent(value) {
  if (value === null || value === undefined) return '0%';
  return Number(value).toFixed(2) + '%';
}

function formatCocTime(value) {
  if (!value) return '';
  // Clash API 时间格式: 20260528T123456.000Z
  const str = String(value);
  if (str.length >= 15 && str.includes('T')) {
    const y = str.substring(0, 4);
    const m = str.substring(4, 6);
    const d = str.substring(6, 8);
    const h = str.substring(9, 11);
    const min = str.substring(11, 13);
    const s = str.substring(13, 15);
    return `${y}/${m}/${d} ${h}:${min}:${s}`;
  }
  // 尝试 Date 解析
  try {
    const date = new Date(value);
    if (!isNaN(date.getTime())) {
      return date.toLocaleString('zh-CN');
    }
  } catch (e) {}
  return String(value);
}

// ===== 字段名翻译 =====

function translateFieldName(key) {
  const map = {
    tag: '标签',
    name: '名称',
    townHallLevel: '大本等级',
    expLevel: '经验等级',
    trophies: '当前奖杯',
    bestTrophies: '最高奖杯',
    warStars: '战争星数',
    attackWins: '进攻胜场',
    defenseWins: '防守胜场',
    builderHallLevel: '建筑大师大本',
    builderBaseTrophies: '夜世界奖杯',
    bestBuilderBaseTrophies: '夜世界最高奖杯',
    role: '部落职位',
    warPreference: '参战偏好',
    donations: '捐兵',
    donationsReceived: '收兵',
    clanCapitalContributions: '都城贡献',
    clanLevel: '部落等级',
    members: '成员数',
    type: '加入类型',
    description: '部落描述',
    clanPoints: '部落奖杯',
    clanBuilderBasePoints: '夜世界部落奖杯',
    requiredTrophies: '所需奖杯',
    requiredBuilderBaseTrophies: '所需夜世界奖杯',
    requiredTownhallLevel: '所需大本等级',
    warFrequency: '开战频率',
    warWinStreak: '连胜',
    warWins: '胜场',
    warTies: '平局',
    warLosses: '败场',
    isWarLogPublic: '战争日志公开',
    warLeague: '部落联赛段位',
    state: '状态',
    teamSize: '参战人数',
    preparationStartTime: '准备开始时间',
    startTime: '开始时间',
    endTime: '结束时间',
    stars: '星数',
    destructionPercentage: '摧毁率',
    attacks: '进攻',
    opponent: '对手',
    clan: '我方部落',
    rounds: '轮次',
    season: '赛季',
    warTags: '战争标签',
    badgeUrls: '徽章',
    iconUrls: '图标',
    level: '等级',
    maxLevel: '最高等级',
    village: '村庄',
    equipment: '装备',
    achievements: '成就',
    troops: '兵种',
    heroes: '英雄',
    spells: '法术',
    labels: '标签',
    playerHouse: '玩家房屋',
    mapPosition: '地图位置',
    bestOpponentAttack: '最佳防守反击',
    attacksPerMember: '每人进攻次数'
  };
  return map[key] || key;
}

// ===== 兵种/英雄名翻译 =====

function translateItemName(name) {
  const map = {
    'Barbarian King': '野蛮人之王',
    'Archer Queen': '弓箭女皇',
    'Grand Warden': '大守护者',
    'Royal Champion': '飞盾战神',
    'Minion Prince': '亡灵王子',
    'Dragon Duke': '巨龙公爵',
    'Battle Machine': '战斗机器',
    'Battle Copter': '战斗直升机'
  };
  return map[name] || name;
}

module.exports = {
  formatRole,
  formatWarPreference,
  formatWarState,
  formatWarResult,
  formatClanType,
  formatWarFrequency,
  formatVillage,
  formatLeagueGroupState,
  formatApiReason,
  formatBoolean,
  formatNumber,
  formatPercent,
  formatCocTime,
  translateFieldName,
  translateItemName
};
