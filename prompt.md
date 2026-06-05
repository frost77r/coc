请读取当前微信小程序 coc 项目代码，并实现“联赛详情页个人排位战况”功能。

目标：
在联赛详情页中，根据报名玩家的段位不同展示不同战况：

1. 如果玩家属于“传奇联赛 1 / Legend League I”
   展示该玩家的“今日传奇战况 / 当日战况”。

2. 如果玩家不是“传奇联赛 1”
   展示该玩家的“当前赛季排位战况”。

重要背景：
官方 Clash of Clans API 不提供个人 ranked / legend 单场 battle log，因此不能只靠官方 API 实现每日战况。
官方 API 只用于获取玩家基础信息，例如：
- playerTag
- name
- trophies
- league
- leagueTier
- legendStatistics
- currentLeagueGroupTag
- currentLeagueSeasonId
- previousLeagueGroupTag
- previousLeagueSeasonId

个人传奇/排位每日战况和赛季战况优先使用第三方 ClashKingAPI：
https://api.clashk.ing/docs

需要通过云函数请求第三方接口，不要在小程序前端直接请求 api.clashk.ing。

一、需要新增云函数能力

在现有 rankService 或新建 leagueBattleService 中实现以下 action：

1. getLeagueRankBattleOverview

入参：
{
  action: "getLeagueRankBattleOverview",
  eventId: "联赛/赛事ID",
  forceRefresh: false
}

逻辑：
1. 根据 eventId 读取当前赛事报名玩家列表。
2. 对每个报名玩家获取玩家基础资料：
   - 优先读取项目现有缓存。
   - 缓存没有时调用官方 API /v1/players/{playerTag}。
3. 判断玩家段位：
   - 如果 player.leagueTier.name 或 player.league.name 中能判断为 Legend League I / Legend I，则 type = "legend_1"。
   - 否则 type = "other_ranked"。
4. 如果是 legend_1：
   - 调用 ClashKingAPI 的玩家 legends 相关接口获取该玩家今日传奇数据。
   - 如果接口返回今日数据，则整理为 todaySummary。
   - 如果没有今日数据，返回 empty 状态。
5. 如果是 other_ranked：
   - 调用 ClashKingAPI 的玩家 stats / legends / ranked 相关接口，尝试获取当前赛季数据。
   - 当前赛季判断优先使用 player.currentLeagueSeasonId。
   - 如果第三方数据中有 seasonId，则必须满足 seasonId === player.currentLeagueSeasonId。
   - 如果第三方数据中没有 seasonId，只能标记为 sourceScope = "third_party_current_or_recent"，不要强行声称是精确当前赛季。
6. 返回所有玩家的战况列表，并按 type 分为：
   - legendOnePlayers
   - otherRankedPlayers

二、需要新增缓存集合

新增集合：player_rank_battle_cache

字段结构：

{
  eventId: string,
  playerTag: string,
  playerName: string,

  type: "legend_1" | "other_ranked",

  leagueName: string,
  leagueTierName: string,
  trophies: number,

  currentLeagueGroupTag: string,
  currentLeagueSeasonId: number,

  source: "clashking",
  sourceScope: "today" | "currentSeason" | "third_party_current_or_recent" | "empty",

  summary: {
    attackCount: number,
    defenseCount: number,
    attackStars: number,
    defenseStars: number,
    netStars: number,
    attackDestructionAvg: number,
    defenseDestructionAvg: number,
    trophyChange: number,
    rankChange: number
  },

  raw: object,

  fetchedAt: Date,
  expireAt: number
}

缓存规则：
1. 同一个 eventId + playerTag，5 分钟内不要重复请求 ClashKingAPI。
2. forceRefresh = true 时可以跳过缓存重新请求。
3. ClashKingAPI 请求失败时，如果缓存存在，返回缓存并标记 stale = true。
4. 如果没有缓存也请求失败，返回 empty 状态，不要让页面报错。

三、段位判断函数

请实现函数：

function getPlayerRankType(player) {
  const leagueName = player.league?.name || "";
  const tierName = player.leagueTier?.name || "";

  if (
    /Legend League I/i.test(tierName) ||
    /Legend I/i.test(tierName) ||
    /Legend League I/i.test(leagueName) ||
    /Legend I/i.test(leagueName)
  ) {
    return "legend_1";
  }

  return "other_ranked";
}

注意：
如果接口只返回 "Legend League"，不能直接判断为 Legend League I。
这种情况下 type 应该是 "other_ranked" 或 "legend_unknown"，不要误判。
如果项目中已经有 leagueTier.id 对应表，可以补充 id 判断，但必须保留 name 判断作为兜底。

四、ClashKingAPI 请求封装

新增文件或函数：

services/clashKingClient.js

要求：
1. baseUrl = "https://api.clashk.ing"
2. playerTag 必须 encodeURIComponent，例如 "#CGQLG909" 要转成 "%23CGQLG909"。
3. 所有请求必须设置 timeout。
4. 如果未来需要 token，不要写在前端，统一从云函数环境变量读取。
5. 封装函数：

async function getPlayerLegends(playerTag) {
  // 请求 ClashKingAPI 中 player legends 相关接口
}

async function getPlayerStats(playerTag) {
  // 请求 ClashKingAPI 中 player stats 相关接口
}

五、传奇 1 今日战况整理规则

实现 normalizeLegendTodayData(raw, player)：

输出：

{
  sourceScope: "today",
  summary: {
    attackCount,
    defenseCount,
    attackStars,
    defenseStars,
    netStars,
    attackDestructionAvg,
    defenseDestructionAvg,
    trophyChange,
    rankChange
  },
  battles: []
}

要求：
1. 优先使用 ClashKingAPI 返回的今日字段。
2. 如果 raw 中存在按日期分组的数据，只取今天的数据。
3. 今天日期使用北京时间或项目统一时区，生成 dateKey，例如 "2026-06-04"。
4. 如果 ClashKingAPI 返回的字段名和预期不一致，请不要硬崩，做兼容读取：
   - attacks / attackCount
   - defenses / defenseCount
   - offense / defense
   - stars / attackStars / defenseStars
   - destruction / destructionPercentage
   - net / netStars
5. 没有今日数据时返回 sourceScope = "empty"。

六、其他段位当前赛季战况整理规则

实现 normalizeCurrentSeasonRankedData(raw, player)：

输出：

{
  sourceScope: "currentSeason" | "third_party_current_or_recent" | "empty",
  summary: {...},
  battles: []
}

规则：
1. 如果 raw 中有 seasonId，并且等于 player.currentLeagueSeasonId，则 sourceScope = "currentSeason"。
2. 如果 raw 中没有 seasonId，但 ClashKingAPI 返回的是当前统计或最近统计，则 sourceScope = "third_party_current_or_recent"。
3. 如果 raw 中 seasonId 不等于 player.currentLeagueSeasonId，则不要使用该数据作为当前赛季数据。
4. 如果无有效数据，返回 empty。

七、联赛详情页 UI 修改

修改 pages/league/manage/detail 页面。

新增一个卡片模块：

标题：
个人排位战况

卡片顶部：
- 刷新按钮：刷新战况
- 说明文案：
  “传奇联赛 1 显示今日战况；其他段位显示当前赛季/第三方已收集到的排位战况。”

新增两个 Tab：
1. 传奇 1 今日
2. 其他段位赛季

传奇 1 今日列表展示：
- 玩家名
- 玩家标签
- 当前奖杯
- 今日进攻次数
- 今日防守次数
- 进攻星数
- 防守被打星数
- 净星数
- 平均摧毁率
- 数据来源状态：today / empty / stale

其他段位赛季列表展示：
- 玩家名
- 玩家标签
- 当前段位
- 当前赛季 ID
- 当前赛季进攻/防守统计
- 净星数或积分变化
- 如果 sourceScope = "third_party_current_or_recent"，页面显示：
  “第三方近期/当前统计，非官方精确赛季日志”
- 如果 empty，显示：
  “暂无第三方收集数据”

八、前端调用方式

在 detail.js 中新增：

loadRankBattleOverview(forceRefresh = false) {
  wx.cloud.callFunction({
    name: "leagueBattleService",
    data: {
      action: "getLeagueRankBattleOverview",
      eventId: this.data.eventId,
      forceRefresh
    }
  })
}

页面加载赛事详情成功后调用一次：
this.loadRankBattleOverview(false)

点击刷新按钮：
this.loadRankBattleOverview(true)

九、返回结构

云函数返回：

{
  ok: true,
  eventId,
  updatedAt,
  summary: {
    totalPlayers,
    legendOneCount,
    otherRankedCount,
    emptyCount,
    staleCount
  },
  legendOnePlayers: [
    {
      playerTag,
      playerName,
      trophies,
      leagueName,
      leagueTierName,
      sourceScope,
      stale,
      summary
    }
  ],
  otherRankedPlayers: [
    {
      playerTag,
      playerName,
      trophies,
      leagueName,
      leagueTierName,
      currentLeagueSeasonId,
      currentLeagueGroupTag,
      sourceScope,
      stale,
      summary
    }
  ]
}

十、错误处理要求

1. 单个玩家请求失败不能影响整个列表。
2. ClashKingAPI 失败时，如果有缓存，返回缓存。
3. 如果没有缓存，返回该玩家 empty 状态。
4. 页面不能因为某个玩家无数据而白屏。
5. 所有未知字段都要做 optional chaining 兼容。

十一、重要限制说明

请在代码注释和页面提示中明确：
1. 官方 Clash API 不提供个人 ranked / legend 单场 battle log。
2. 传奇 1 今日战况来自 ClashKingAPI 等第三方统计数据。
3. 其他段位当前赛季数据如果第三方没有明确 seasonId，只能显示为“第三方近期/当前统计”，不能强行说是官方精确当前赛季日志。
4. 当前赛季判断优先使用 currentLeagueSeasonId。
5. 只有当第三方数据的 seasonId 等于 player.currentLeagueSeasonId 时，才能标记 sourceScope = "currentSeason"。

十二、输出要求

完成后请输出：
1. 修改了哪些文件。
2. 新增了哪些云数据库集合。
3. 新增了哪些云函数 action。
4. ClashKingAPI 调用失败时的降级逻辑。
5. 如何判断 Legend League I。
6. 如何判断当前赛季。
7. 如何在页面展示 empty / stale / third_party_current_or_recent 状态。