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
  const map = { open: '自由加入', inviteOnly: '需要邀请', closed: '不可加入' };
  return map[type] || '未知';
}

function formatWarFrequency(value) {
  const map = {
    always: '随时开战',
    moreThanOncePerWeek: '每周多次',
    oncePerWeek: '每周一次',
    lessThanOncePerWeek: '偶尔开战',
    never: '从不开战',
    unknown: '未设置'
  };
  return map[value] || '未设置';
}

function formatVillage(value) {
  const map = { home: '主世界', builderBase: '夜世界', clanCapital: '部落都城' };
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

function formatCapitalRaidState(state) {
  const map = {
    notStarted: '未开始',
    ongoing: '进行中',
    ended: '已结束'
  };
  return map[state] || state || '未知';
}

function translateCapitalLeagueName(name) {
  if (!name) return '';
  const map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜 III',
    'Bronze League II': '青铜 II',
    'Bronze League I': '青铜 I',
    'Silver League III': '白银 III',
    'Silver League II': '白银 II',
    'Silver League I': '白银 I',
    'Gold League III': '黄金 III',
    'Gold League II': '黄金 II',
    'Gold League I': '黄金 I',
    'Crystal League III': '水晶 III',
    'Crystal League II': '水晶 II',
    'Crystal League I': '水晶 I',
    'Master League III': '大师 III',
    'Master League II': '大师 II',
    'Master League I': '大师 I',
    'Champion League III': '冠军 III',
    'Champion League II': '冠军 II',
    'Champion League I': '冠军 I',
    'Titan League III': '泰坦 III',
    'Titan League II': '泰坦 II',
    'Titan League I': '泰坦 I',
    'Legend League': '传奇联赛'
  };
  return map[name] || name;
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
  try {
    const date = new Date(value);
    if (!isNaN(date.getTime())) {
      return date.toLocaleString('zh-CN');
    }
  } catch (e) {}
  return String(value);
}

// ===== 联赛名翻译 =====

function translateLeagueName(name) {
  if (!name) return '';
  const map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜 III',
    'Bronze League II': '青铜 II',
    'Bronze League I': '青铜 I',
    'Silver League III': '白银 III',
    'Silver League II': '白银 II',
    'Silver League I': '白银 I',
    'Gold League III': '黄金 III',
    'Gold League II': '黄金 II',
    'Gold League I': '黄金 I',
    'Crystal League III': '水晶 III',
    'Crystal League II': '水晶 II',
    'Crystal League I': '水晶 I',
    'Master League III': '大师 III',
    'Master League II': '大师 II',
    'Master League I': '大师 I',
    'Champion League III': '冠军 III',
    'Champion League II': '冠军 II',
    'Champion League I': '冠军 I',
    'Titan League III': '泰坦 III',
    'Titan League II': '泰坦 II',
    'Titan League I': '泰坦 I',
    'Legend League': '传奇联赛'
  };
  return map[name] || name;
}

// ===== 部落战联赛段位翻译 =====

function translateWarLeagueName(name) {
  if (!name) return '';
  const map = {
    'Unranked': '未定级',
    'Bronze League III': '青铜 III',
    'Bronze League II': '青铜 II',
    'Bronze League I': '青铜 I',
    'Silver League III': '白银 III',
    'Silver League II': '白银 II',
    'Silver League I': '白银 I',
    'Gold League III': '黄金 III',
    'Gold League II': '黄金 II',
    'Gold League I': '黄金 I',
    'Crystal League III': '水晶 III',
    'Crystal League II': '水晶 II',
    'Crystal League I': '水晶 I',
    'Master League III': '大师 III',
    'Master League II': '大师 II',
    'Master League I': '大师 I',
    'Champion League III': '冠军 III',
    'Champion League II': '冠军 II',
    'Champion League I': '冠军 I',
    'Titan League III': '泰坦 III',
    'Titan League II': '泰坦 II',
    'Titan League I': '泰坦 I',
    'Legend League': '传奇联赛'
  };
  return map[name] || name;
}

// ===== 建筑大师联赛翻译 =====

function translateBuilderBaseLeagueName(name) {
  if (!name) return '';
  // 先尝试精确匹配
  const exactMap = {
    'Wood League': '木牌联赛',
    'Clay League': '黏土联赛',
    'Stone League': '石头联赛',
    'Copper League': '铜牌联赛',
    'Brass League': '黄铜联赛',
    'Iron League': '铁牌联赛',
    'Steel League': '钢铁联赛',
    'Titanium League': '钛金联赛',
    'Platinum League': '铂金联赛',
    'Emerald League': '翡翠联赛',
    'Ruby League': '红宝石联赛',
    'Diamond League': '钻石联赛',
    'Legend League': '传奇联赛'
  };
  if (exactMap[name]) return exactMap[name];

  // 处理带 I/II/III 后缀的情况
  const suffixMatch = name.match(/^(.+?)\s+(I{1,3})$/);
  if (suffixMatch) {
    const baseName = suffixMatch[1];
    const suffix = suffixMatch[2];
    if (exactMap[baseName]) return exactMap[baseName] + ' ' + suffix;
  }

  return name;
}

// ===== 赛季段位名翻译 =====

function translateLeagueTierName(name) {
  if (!name) return '';
  // 匹配 "XXX League N" 格式
  const match = name.match(/^(\w+(?:\s+\w+)*)\s+League\s+(\d+)$/);
  if (match) {
    const baseName = match[1];
    const num = match[2];
    const baseMap = {
      'Electro': '雷龙',
      'Fire': '火焰',
      'Ice': '冰霜',
      'Dark': '暗黑',
      'Dragon': '巨龙',
      'Lightning': '闪电',
      'Poison': '剧毒',
      'Earthquake': '地震',
      'Inferno': '地狱',
      'Lava': '熔岩',
      'Frozen': '冰封',
      'Shadow': '暗影',
      'Storm': '风暴',
      'Thunder': '雷霆',
      'Void': '虚空',
      'Crystal': '水晶',
      'Diamond': '钻石',
      'Gold': '黄金',
      'Silver': '白银',
      'Bronze': '青铜',
      'Platinum': '铂金',
      'Ruby': '红宝石',
      'Emerald': '翡翠',
      'Sapphire': '蓝宝石',
      'Titan': '泰坦',
      'Champion': '冠军',
      'Master': '大师',
      'Legend': '传奇'
    };
    return (baseMap[baseName] || baseName) + '联赛 ' + num;
  }
  // 不带数字的段位
  const simpleMap = {
    'Electro League': '雷龙联赛',
    'Fire League': '火焰联赛',
    'Ice League': '冰霜联赛',
    'Dark League': '暗黑联赛',
    'Legend League': '传奇联赛'
  };
  return simpleMap[name] || name;
}

// ===== 字段名翻译 =====

function translateBattleType(type) {
  const map = {
    ranked: '排位赛',
    legend: '传奇联赛',
    homeVillage: '主世界',
    builderBase: '建筑大师'
  };
  return map[type] || type || '其他';
}

function translateResourceName(name) {
  const map = {
    Gold: '金币',
    Elixir: '圣水',
    DarkElixir: '黑油',
    Diamonds: '宝石',
    CommonOre: '蓝矿',
    RareOre: '紫矿',
    EpicOre: '星矿',
    EventTokens: '活动币',
    ClanEventResource: '部落活动资源'
  };
  return map[name] || name;
}

function formatLeagueSeason(leagueSeasonId) {
  if (!leagueSeasonId) return '未知赛季';
  try {
    const d = new Date(Number(leagueSeasonId) * 1000);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    return `${y}年${m}月赛季`;
  } catch (e) {
    return `赛季 ${leagueSeasonId}`;
  }
}

function translateLeagueTierId(id) {
  const numId = Number(id);
  if (!isNaN(numId) && numId >= 105000001 && numId <= 105000036) {
    const tier = numId - 105000000;
    let name = '';
    if (tier <= 3) name = '骷髅';
    else if (tier <= 6) name = '野蛮人';
    else if (tier <= 9) name = '弓箭手';
    else if (tier <= 12) name = '法师';
    else if (tier <= 15) name = '武神';
    else if (tier <= 18) name = '女巫';
    else if (tier <= 21) name = '戈仑石人';
    else if (tier <= 24) name = '皮卡超人';
    else if (tier <= 27) name = '泰坦';
    else if (tier <= 30) name = '巨龙';
    else if (tier <= 33) name = '雷龙';
    else if (tier <= 36) name = '传奇';

    if (name === '传奇') {
      const romanMap = {
        1: 'III',
        2: 'II',
        0: 'I'
      };
      const subTier = romanMap[tier % 3];
      return `${name}联赛 ${subTier}`;
    } else {
      return `${name}联赛 ${tier}`;
    }
  }

  const map = {
    105000031: '雷龙联赛 31',
    105000032: '雷龙联赛 32',
    105000033: '雷龙联赛 33'
  };
  return map[id] || `段位 ${id}`;
}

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

// ===== 兵种/英雄/法术/装备名翻译 =====

function translateItemName(name) {
  const map = {
    // 英雄
    'Barbarian King': '野蛮人之王',
    'Archer Queen': '弓箭女皇',
    'Grand Warden': '大守护者',
    'Royal Champion': '飞盾战神',
    'Minion Prince': '亡灵王子',
    'Dragon Duke': '飞龙公爵',
    'Battle Machine': '战斗机器',
    'Battle Copter': '战斗直升机',

    // 主世界兵种
    'Barbarian': '野蛮人',
    'Archer': '弓箭手',
    'Goblin': '哥布林',
    'Giant': '巨人',
    'Wall Breaker': '炸弹人',
    'Balloon': '气球兵',
    'Wizard': '法师',
    'Healer': '天使',
    'Dragon': '飞龙',
    'P.E.K.K.A': '皮卡超人',
    'Baby Dragon': '飞龙宝宝',
    'Miner': '掘地矿工',
    'Electro Dragon': '雷电飞龙',
    'Yeti': '雪怪',
    'Dragon Rider': '龙骑士',
    'Electro Titan': '雷电泰坦',
    'Root Rider': '根蔓骑士',
    'Druid': '德鲁伊',
    'Thrower': '巨矛投手',
    'Meteor Golem': '陨石戈仑',
    'Ruin Witch': '废墟女巫',
    'Minion': '亡灵',
    'Hog Rider': '野猪骑士',
    'Valkyrie': '瓦基丽武神',
    'Golem': '戈仑石人',
    'Witch': '女巫',
    'Lava Hound': '熔岩猎犬',
    'Bowler': '巨石投手',
    'Ice Golem': '戈仑冰人',
    'Headhunter': '英雄猎手',
    'Apprentice Warden': '守护者学徒',

    // 超级兵
    'Super Barbarian': '超级野蛮人',
    'Super Archer': '超级弓箭手',
    'Super Wall Breaker': '超级炸弹人',
    'Super Giant': '超级巨人',
    'Sneaky Goblin': '隐秘哥布林',
    'Rocket Balloon': '火箭气球兵',
    'Super Wizard': '超级法师',
    'Super Dragon': '超级飞龙',
    'Inferno Dragon': '地狱飞龙',
    'Super Minion': '超级亡灵',
    'Super Valkyrie': '超级瓦基丽武神',
    'Super Witch': '超级女巫',
    'Ice Hound': '寒冰猎犬',
    'Super Bowler': '超级巨石投手',
    'Super Miner': '超级矿工',
    'Super Hog Rider': '超级野猪骑士',
    'Super Yeti': '超级雪怪',

    // 夜世界兵种
    'Raged Barbarian': '狂暴野蛮人',
    'Sneaky Archer': '隐秘弓箭手',
    'Beta Minion': '异变亡灵',
    'Boxer Giant': '巨人拳击手',
    'Bomber': '炸弹兵',
    'Cannon Cart': '加农炮战车',
    'Night Witch': '暗夜女巫',
    'Drop Ship': '骷髅气球',
    'Power P.E.K.K.A': '超级皮卡',
    'Hog Glider': '野猪飞骑',
    'Electrofire Wizard': '电火法师',

    // 攻城机器
    'Wall Wrecker': '攻城战车',
    'Battle Blimp': '攻城飞艇',
    'Stone Slammer': '攻城气球',
    'Siege Barracks': '攻城训练营',
    'Log Launcher': '攻城滚木车',
    'Flame Flinger': '攻城烈焰车',
    'Battle Drill': '攻城钻机',
    'Troop Launcher': '部队发射器',
    'Furnace': '熔炉',
    'Sky Wagon': '空中战车',

    // 英雄战宠
    'L.A.S.S.I': '莱希',
    'Mighty Yak': '大牦',
    'Electro Owl': '闪枭',
    'Unicorn': '独角',
    'Phoenix': '凤凰',
    'Poison Lizard': '猛蜥',
    'Diggy': '地兽',
    'Frosty': '冰牙',
    'Spirit Fox': '灵狐',
    'Angry Jelly': '愤怒水母',
    'Sneezy': '阿啾',
    'Greedy Raven': '贪婪渡鸦',

    // 法术
    'Lightning Spell': '闪电法术',
    'Healing Spell': '治疗法术',
    'Rage Spell': '狂暴法术',
    'Jump Spell': '弹跳法术',
    'Freeze Spell': '冰冻法术',
    'Poison Spell': '毒药法术',
    'Earthquake Spell': '地震法术',
    'Haste Spell': '急速法术',
    'Clone Spell': '镜像法术',
    'Skeleton Spell': '骷髅法术',
    'Bat Spell': '蝙蝠法术',
    'Invisibility Spell': '隐形法术',
    'Recall Spell': '回溯法术',
    'Overgrowth Spell': '蔓生法术',
    'Revive Spell': '复苏法术',
    'Ice Block Spell': '冰块法术',
    'Totem Spell': '图腾法术',
    'Angry Spell': '愤怒法术',
    'Heroic Spell': '英雄法术',

    // 19本小队与大本守卫
    'Barch Squad': '胡弓小队',
    'Giant Wizard Squad': '胖法小队',
    'Wall Breaker Squad': '炸弹小队',
    'Minion Squad': '亡灵小队',
    'Balloon Squad': '气球小队',
    'Golem Witch Squad': '石巫小队',
    'Hog Rider Squad': '野猪小队',
    'Miner Squad': '矿工小队',
    'Healer Squad': '天使小队',
    'P.E.K.K.A Titan Squad': '皮卡泰坦小队',
    'Dragons Squad': '飞龙小队',
    'Baby Dragon Squad': '龙宝小队',
    'Smasher': '粉碎者',
    'Logger': '伐木者',
    'Longshot': '远袭者',

    // 限时活动兵种与法术
    'Ice Wizard': '寒冰法师',
    'Ram Rider': '攻城蛮羊',
    'C.O.O.K.I.E': '姜饼皮卡',
    'Ice Minion': '寒冰亡灵',
    'Elephant Rider': '巨象骑士',
    'Yeti Undertaker': '雪怪掘墓',
    'Totem Thrower': '图腾投手',
    "Santa's Surprise": '圣诞奇袭',
    'Bag of Frostmites': '冰螨袋',

    // 英雄装备（保留官方简中名称）
    'Giant Gauntlet': '巨型手套',
    'Rocket Spear': '火箭飞矛',
    'Spiky Ball': '尖刺足球',
    'Frozen Arrow': '冰封箭矢',
    'Heroic Torch': '英雄火炬',
    'Fireball': '巨大火球',
    'Snake Bracelet': '灵蛇手镯',
    'Magic Mirror': '克隆魔镜',
    'Electro Boots': '雷电战靴',
    'Action Figure': '动作人偶',
    'Meteor Staff': '陨石法杖',
    'Stick Horse': '木棍马驹',
    'Rocket Backpack': '火箭背包',
    'Barbarian Puppet': '野蛮人木偶',
    'Rage Vial': '狂暴药水',
    'Archer Puppet': '弓箭手木偶',
    'Invisibility Vial': '隐形药水',
    'Eternal Tome': '永恒书卷',
    'Life Gem': '生命宝石',
    'Seeking Shield': '寻踪飞盾',
    'Royal Gem': '皇家宝石',
    'Earthquake Boots': '地震金靴',
    'Hog Rider Puppet': '野猪骑士木偶',
    'Vampstache': '治疗胡须',
    'Haste Vial': '急速药水',
    'Giant Arrow': '巨型箭矢',
    'Healer Puppet': '天使木偶',
    'Rage Gem': '狂暴宝石',
    'Healing Tome': '治疗书卷',
    'Henchmen Puppet': '护卫玩偶',
    'Dark Orb': '暗黑魔球',
    'Metal Pants': '铁甲短裤',
    'Noble Iron': '贵族哑铃',
    'Fire Heart': '烈焰之心',
    'Stun Blaster': '震爆器',
    'Flame Blower': '助燃器',
    'Lavaloon Puppet': '熔岩气球玩偶',
    'Frost Flake': '冷冽冰晶',
    'Dark Crown': '暗黑皇冠',
    'Electro Fangs': '雷电獠牙',
    'Monolith Arrow': '擎天箭矢',
    'Blizzard Axe': '暴雪战斧',
    'Portal Pendant': '传送吊坠',
    'Revenge Deck': '复仇卡组'
  };
  return map[name] || name;
}

// ===== 成就名翻译（对齐国服/简中官方译名）=====

function translateAchievementName(name) {
  if (!name) return '';
  const map = {
    'Bigger Coffers': '财源滚滚',
    'Get those Goblins!': '剿灭哥布林',
    'Bigger & Better': '发展壮大',
    'Nice and Tidy': '整洁有序',
    'Release the Beasts': '释放野兽',
    'Gold Grab': '淘金热',
    'Elixir Escapade': '圣水大盗',
    'Sweet Victory!': '旗开得胜',
    'Empire Builder': '帝国崛起',
    'Wall Buster': '破墙高手',
    'Humiliator': '拆本达人',
    'Union Buster': '工人克星',
    'Conqueror': '征服者',
    'Unbreakable': '坚不可摧',
    'Friend in Need': '患难之交',
    'Mortar Mauler': '迫击炮克星',
    'Heroic Heist': '黑油大盗',
    'League All-Star': '联赛明星',
    'X-Bow Exterminator': '连弩终结者',
    'X-Bow ounter': '连弩终结者',
    'Firefighter': '灭火先锋',
    'War Hero': '部落战英雄',
    'Clan War Wealth': '部落战财富',
    'Anti-Artillery': '火炮克星',
    'Sharing is Caring': '乐善好施',
    'Keep Your Account Safe!': '保护账号安全',
    'Master Engineering': '夜世界大师',
    'Next Generation Model': '新生代部队',
    'Un-Build-It': '拆屋能手',
    'Un-Build It': '拆屋能手',
    'Champion Builder': '建筑大师冠军',
    'High Gear': '改装大师',
    'Hidden Treasures': '隐藏宝藏',
    'Games Champion': '部落竞赛冠军',
    'Dragon Slayer': '屠龙勇士',
    'War League Legend': '联赛传奇',
    'Well Seasoned': '赛季达人',
    'Shattered and Scattered': '投石炮克星',
    'Not So Easy This Time': '没那么简单',
    'Bust This!': '摧毁大本',
    'Superb Work': '超级强化',
    'Siege Sharer': '攻城援助',
    'Aggressive Capitalism': '掠夺先锋',
    'Most Valuable Clanmate': '最佳部落成员',
    'Counterspell': '法术克星',
    'Monolith Masher': '巨石碑克星',
    'Multi-Archer Tower Terminator': '多人箭塔克星',
    'Ricochet Cannon Crusher': '跳弹炮克星',
    'Firespitter Finisher': '喷火器克星',
    'Multi-Gear Tower Trampler': '复合塔克星',
    'Dragon Ride': '飞龙骑手',
    'Treasurer': '宝库管家',
    'Not So Blind This Time': '慧眼识途'
  };
  return map[name] || name;
}

// ===== 成就描述翻译 =====

function translateAchievementInfo(name, info) {
  const map = {
    'Bigger Coffers': '升级储金罐以存储更多金币',
    'Get those Goblins!': '在单人模式中赢得星星',
    'Bigger & Better': '升级大本营',
    'Nice and Tidy': '清除村庄中的障碍物',
    'Gold Grab': '在联机模式中掠夺金币',
    'Elixir Escapade': '在联机模式中掠夺圣水',
    'Dragon Slayer': '在单人模式中击败巨龙',
    'X-Bow Exterminator': '在联机模式中摧毁 X 连弩',
    'X-Bow ounter': '在联机模式中摧毁 X 连弩',
    'Firefighter': '在联机模式中摧毁地狱之塔',
    'War Hero': '在部落对战中为部落赢得星星',
    'Sweet Victory!': '在联机模式中赢得奖杯',
    'Unbreakable': '成功抵御敌人的进攻',
    'Friend in Need': '向部落成员捐赠援兵',
    'Empire Builder': '重建部落城堡',
    'Wall Buster': '在联机模式中摧毁城墙',
    'Humiliator': '在联机模式中摧毁大本营',
    'Conqueror': '在联机模式中赢得进攻胜利',
    'League All-Star': '加入联赛并冲击更高段位',
    'Keep Your Account Safe!': '绑定账号保护村庄安全',
    'Master Engineering': '升级夜世界建筑大师大本营',
    'Next Generation Model': '在夜世界解锁新兵种',
    'Un-Build-It': '在夜世界对战中摧毁建筑大师大本营',
    'Un-Build It': '在夜世界对战中摧毁建筑大师大本营',
    'Champion Builder': '在夜世界赢得奖杯',
    'High Gear': '改装主世界防御建筑',
    'Hidden Treasures': '修复夜世界宝石矿井',
    'Games Champion': '在部落竞赛中累计获得积分',
    'Dragon Ride': '在联机模式中摧毁巨龙',
    'Anti-Artillery': '在联机模式中摧毁天鹰火炮',
    'Shattered and Scattered': '在联机模式中摧毁投石炮',
    'Sharing is Caring': '向部落成员捐赠法术',
    'Siege Sharer': '向部落成员捐赠攻城机器',
    'Heroic Heist': '在联机模式中掠夺暗黑重油',
    'Treasurer': '从部落城堡宝库收集战利品',
    'Counterspell': '在联机模式中摧毁法术塔',
    'Monolith Masher': '在联机模式中摧毁巨石碑',
    'Not So Blind This Time': '在联机模式中摧毁法术塔',
    'Aggressive Capitalism': '在都城突袭中掠夺都城金币',
    'Most Valuable Clanmate': '在部落都城贡献都城金币',
    'Superb Work': '强化超级部队',
    'War League Legend': '在部落对战联赛中赢得星星',
    'Well Seasoned': '在月度挑战中获得积分'
  };
  return map[name] || info;
}

// ===== 部落标签 & 玩家标签翻译 =====

function translateLabelName(name) {
  if (!name) return '';
  const map = {
    'Clan Wars': '部落对战',
    'Clan War League': '部落对战联赛',
    'Trophy Pushing': '冲杯',
    'Friendly Wars': '友谊战',
    'Clan Games': '部落竞赛',
    'Builder Base': '夜世界',
    'Base Designing': '阵型设计',
    'International': '国际交流',
    'Farming': '日常打资源',
    'Active Donator': '活跃捐兵',
    'Active Daily': '每日活跃',
    'Hungry Learner': '虚心学习',
    'Friendly': '友好互助',
    'Talkative': '活跃爱聊',
    'Teacher': '热心导师',
    'Competitive': '竞技冲榜',
    'Newbie': '萌新成长',
    'Relaxed': '休闲养老',
    'Underdog': '逆袭黑马',
    'Veteran': '资深老将',
    'Clan Capital': '部落都城',
    'Raid Weekends': '突袭周末',
    'Donations': '积极捐兵',
    'Beginner Friendly': '欢迎新手',
    'Farming Wars': '互刷部落战',
    'Esports': '电竞赛事'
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
  formatCapitalRaidState,
  formatApiReason,
  formatBoolean,
  formatNumber,
  formatPercent,
  formatCocTime,
  translateFieldName,
  translateItemName,
  translateLeagueName,
  translateWarLeagueName,
  translateBuilderBaseLeagueName,
  translateLeagueTierName,
  translateCapitalLeagueName,
  translateAchievementName,
  translateAchievementInfo,
  translateLabelName,
  translateBattleType,
  translateResourceName,
  formatLeagueSeason,
  translateLeagueTierId
};
