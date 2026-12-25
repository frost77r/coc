'use strict';
// CWL 联赛报表 + 战力排行 + 分享卡片（SQLite / 本地文件迁移）
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { encodeTag, clashRequest } = require('../clashClient');
const { getDb } = require('../db');

const REPORT_ROOT = path.resolve(__dirname, '../../data/reports');
const REPORT_TOKEN_TTL_MS = 15 * 60 * 1000;
const MAX_WARS = 35;
const WAR_FETCH_CONCURRENCY = 5;
const REPORT_FETCH_TIMEOUT_MS = 90 * 1000;
const ACTIONS = ['getCwlReportStatus', 'generateCWLReport', 'generateCWLPowerRanking', 'generateCWLShareCard', 'health'];

async function cwlReportService(ctx) {
  const event = ctx.data || {};
  const action = ctx.action;
  try {
    if (action !== 'health' && !canAccessClan(event.clanTag, ctx.openid)) return { ok: false, message: '仅部落管理者可查询或生成报表' };
    switch (action) {
      case 'getCwlReportStatus': return await getCwlReportStatus(event);
      case 'generateCWLReport': return await generateCWLReport(event);
      case 'generateCWLPowerRanking': return await generateCWLPowerRanking(event);
      case 'generateCWLShareCard': return await generateCWLShareCard(event);
      case 'health': return { ok: true, service: 'cwlReportService', reportRoot: 'data/reports' };
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cwlReportService error:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}

// ========== CWL 状态检查 ==========

/**
 * 查询数据库判断该部落是否有已结束的 CWL
 * 通过 cwl_events 集合查询（不依赖实时 API）
 */
async function getCwlReportStatus(event) {
  if (!event.clanTag) return { ok: false, message: '请提供 clanTag' };
  const tag = normalizeTag(event.clanTag);
  try {
    const rows = getDb().prepare(`SELECT id, season, title, clanTags_json, payload_json, created_at FROM cwl_events
      WHERE status='closed' AND (clanTags_json LIKE ? OR payload_json LIKE ?)
      ORDER BY created_at DESC LIMIT 100`).all(`%${tag}%`, `%${tag}%`);
    const evt = rows.find((row) => {
      const payload = parseJson(row.payload_json, {});
      const clans = parseJson(row.clanTags_json, []);
      return payload.clanTag === tag || (Array.isArray(clans) && clans.includes(tag));
    });
    return evt ? { ok: true, ended: true, seasonId: evt.season || '', eventName: evt.title || '', eventId: String(evt.id) } : { ok: true, ended: false };
  } catch (e) {
    console.error('getCwlReportStatus error:', e);
    return { ok: false, message: '查询失败' };
  }
}

// ========== 公共数据获取 ==========

/**
 * 获取 CWL 战斗数据（leagueGroup + 每场 war 详情）
 * 返回 { leagueGroup, warResults, seasonId, tag, allWarTags }
 */
function canAccessClan(clanTag, openid) {
  if (!clanTag || !openid) return false;
  const db = getDb();
  const tag = normalizeTag(clanTag);
  const binding = db.prepare("SELECT 1 FROM coc_player_bindings WHERE _openid=? AND verified=1 AND clanTag=? AND role IN ('leader','coLeader') LIMIT 1").get(openid, tag);
  if (binding) return true;
  const group = db.prepare("SELECT 1 FROM clan_group_clans c JOIN clan_group_members m ON m.groupId=c.groupId WHERE c.clanTag=? AND c.status='active' AND m._openid=? AND m.status='active' AND m.role IN ('leader','deputy') LIMIT 1").get(tag, openid);
  return !!group;
}

async function fetchWarData(clanTag) {
  const tag = normalizeTag(clanTag);
  const deadline = Date.now() + REPORT_FETCH_TIMEOUT_MS;
  const groupRes = await withTimeout(
    clashRequest(`/clans/${encodeTag(tag)}/currentwar/leaguegroup`),
    remainingTime(deadline)
  );
  if (!groupRes.ok || !groupRes.data) {
    return { ok: false, message: groupRes.message || '获取联赛信息失败' };
  }
  const leagueGroup = groupRes.data;

  const seasonId = leagueGroup.season || '';

  const allWarTags = [];
  for (const round of (leagueGroup.rounds || [])) {
    for (const wTag of (round.warTags || [])) {
      if (wTag && wTag !== '#0') allWarTags.push(wTag);
    }
  }
  if (allWarTags.length === 0) {
    return { ok: false, message: '未找到任何对战记录' };
  }

  if (allWarTags.length > MAX_WARS) return { ok: false, message: '本次报表战斗数量超过上限（35）' };
  const detailResults = await mapWithConcurrency(allWarTags, WAR_FETCH_CONCURRENCY, async (wTag) => {
    const timeoutMs = remainingTime(deadline);
    if (timeoutMs <= 0) return { ok: false, message: '报表获取超时' };
    const res = await withTimeout(
      clashRequest(`/clanwarleagues/wars/${encodeTag(wTag)}`),
      timeoutMs
    );
    if (!res.ok || !res.data) return { ok: false, message: res.message || '获取对战详情失败' };
    return { ok: true, war: res.data };
  });

  const warResults = [];
  const failedWars = [];
  detailResults.forEach((result, index) => {
    const warTag = allWarTags[index];
    if (result.ok) warResults.push({ warTag, war: result.war });
    else failedWars.push({ warTag, message: result.message || '获取对战详情失败' });
  });
  if (warResults.length === 0) {
    return { ok: false, message: '无法获取任何对战详情', failedWars };
  }

  return {
    ok: true,
    leagueGroup,
    warResults,
    seasonId,
    tag,
    allWarTags,
    partial: failedWars.length > 0,
    failedWars
  };
}

function remainingTime(deadline) {
  return Math.max(0, deadline - Date.now());
}

function withTimeout(promise, timeoutMs) {
  if (timeoutMs <= 0) return Promise.resolve({ ok: false, message: '报表获取超时' });
  let timer;
  return Promise.race([
    promise,
    new Promise(resolve => {
      timer = setTimeout(() => resolve({ ok: false, message: '报表获取超时' }), timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let index = 0;

  async function run() {
    while (true) {
      const current = index;
      index += 1;
      if (current >= items.length) return;
      try {
        results[current] = await worker(items[current], current);
      } catch (err) {
        results[current] = { ok: false, message: err.message || '获取对战详情失败' };
      }
    }
  }

  const runners = [];
  const size = Math.min(concurrency, items.length);
  for (let i = 0; i < size; i += 1) runners.push(run());
  await Promise.all(runners);
  return results;
}

/**
 * 聚合每场 war 的攻防数据（供多个 action 复用）
 * 返回 { playerStatsMap, attackLog, defenseLog, warSummary }
 */
function aggregateWarData(warData) {
  const { leagueGroup, warResults, tag } = warData;
  const playerStatsMap = {};
  const attackLog = [];
  const defenseLog = [];
  const warSummary = [];
  let warIdx = 0;

  for (const { warTag: wTag, war } of warResults) {
    warIdx++;
    let ourSide = null;
    let enemySide = null;
    if (war.clan && war.clan.tag === tag) {
      ourSide = war.clan;
      enemySide = war.opponent;
    } else if (war.opponent && war.opponent.tag === tag) {
      ourSide = war.opponent;
      enemySide = war.clan;
    } else {
      continue;
    }

    const roundIdx = findRoundIndex(leagueGroup, wTag);
    const memberNameMap = {};
    buildMemberNameMap(ourSide, memberNameMap);
    buildMemberNameMap(enemySide, memberNameMap);

    for (const m of (ourSide.members || [])) {
      if (!playerStatsMap[m.tag]) {
        playerStatsMap[m.tag] = {
          name: m.name,
          tag: m.tag,
          townHallLevel: m.townhallLevel || m.townHallLevel || 0,
          attackCount: 0,
          star3: 0, star2: 0, star1: 0, star0: 0,
          attackTotalDestruction: 0,
          defenseCount: 0,
          defenseStar3: 0, defenseStar2: 0, defenseStar1: 0, defenseStar0: 0,
          defenseTotalDestruction: 0,
          battlesAttended: 0,
          starsPerRound: []  // 每轮星数，用于计算稳定性
        };
      }
      playerStatsMap[m.tag].battlesAttended++;
    }

    for (const m of (ourSide.members || [])) {
      const roundStars = [];
      for (const attack of (m.attacks || [])) {
        const defenderName = memberNameMap[attack.defenderTag] || '未知';
        attackLog.push({
          round: roundIdx, time: war.startTime || '',
          attackerName: m.name, attackerTag: m.tag,
          defenderName, defenderTag: attack.defenderTag,
          stars: attack.stars || 0,
          destruction: attack.destructionPercentage || 0
        });
        const ps = playerStatsMap[m.tag];
        ps.attackCount++;
        const s = attack.stars || 0;
        roundStars.push(s);
        if (s === 3) ps.star3++;
        else if (s === 2) ps.star2++;
        else if (s === 1) ps.star1++;
        else ps.star0++;
        ps.attackTotalDestruction += (attack.destructionPercentage || 0);
      }
      if (roundStars.length > 0) {
        playerStatsMap[m.tag].starsPerRound.push(roundStars.reduce((a, b) => a + b, 0));
      }
    }

    for (const m of (enemySide.members || [])) {
      for (const attack of (m.attacks || [])) {
        const defenderName = memberNameMap[attack.defenderTag] || '未知';
        defenseLog.push({
          round: roundIdx, time: war.startTime || '',
          defenderName, defenderTag: attack.defenderTag,
          attackerName: m.name, attackerTag: m.tag,
          stars: attack.stars || 0,
          destruction: attack.destructionPercentage || 0
        });
        const ps = playerStatsMap[attack.defenderTag];
        if (ps) {
          ps.defenseCount++;
          const s = attack.stars || 0;
          if (s === 3) ps.defenseStar3++;
          else if (s === 2) ps.defenseStar2++;
          else if (s === 1) ps.defenseStar1++;
          else ps.defenseStar0++;
          ps.defenseTotalDestruction += (attack.destructionPercentage || 0);
        }
      }
    }

    const ourStars = ourSide.stars || 0;
    const ourDest = ourSide.destructionPercentage || 0;
    const theirStars = (enemySide && enemySide.stars) || 0;
    const theirDest = (enemySide && enemySide.destructionPercentage) || 0;
    let result = '平局';
    if (ourStars > theirStars) result = '胜利';
    else if (ourStars < theirStars) result = '失败';
    else if (ourDest > theirDest) result = '胜利';
    else if (ourDest < theirDest) result = '失败';

    warSummary.push({
      warIndex: warIdx, round: roundIdx,
      opponentName: enemySide ? enemySide.name : '未知',
      opponentTag: enemySide ? enemySide.tag : '',
      result, ourStars, ourDestruction: ourDest,
      theirStars, theirDestruction: theirDest
    });
  }

  return { playerStatsMap, attackLog, defenseLog, warSummary };
}

// ========== Excel 报表 ==========

async function generateCWLReport(event) {
  const { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请提供 clanTag' };

  cleanupExpiredReports();
  const warData = await fetchWarData(clanTag);
  if (!warData.ok) return warData;

  const { leagueGroup, seasonId, tag } = warData;

  const cacheKey = `cwlReport:${tag}:${seasonId}`;
  const cached = readCache(cacheKey);
  if (cached && cached.fileName && fs.existsSync(reportPath(cached.fileName))) {
    return { ok: true, url: makeDownloadUrl(cached.fileName), seasonId, stats: cached.stats, cached: true, partial: warData.partial, failedWars: warData.failedWars };
  }

  const { playerStatsMap, attackLog, defenseLog, warSummary } = aggregateWarData(warData);

  const ExcelJS = require('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'COC Helper';
  workbook.created = new Date();

  buildSummarySheet(workbook, playerStatsMap);
  buildAttackLogSheet(workbook, attackLog);
  buildDefenseLogSheet(workbook, defenseLog);
  buildWarSummarySheet(workbook, warSummary);

  const maxFiles = 100;
  const fileName = `${safeSegment(tag)}-${safeSegment(seasonId || 'unknown')}.xlsx`;
  if (fs.existsSync(REPORT_ROOT)) {
    const reports = fs.readdirSync(REPORT_ROOT, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name.endsWith('.xlsx'));
    if (reports.length >= maxFiles && !reports.some(entry => entry.name === fileName)) return { ok: false, message: '报表存储已达上限，请稍后重试' };
  }
  const buffer = await workbook.xlsx.writeBuffer();
  if (buffer.length > 20 * 1024 * 1024) return { ok: false, message: '报表文件超过大小限制' };
  const destination = reportPath(fileName);
  fs.mkdirSync(REPORT_ROOT, { recursive: true, mode: 0o700 });
  fs.writeFileSync(destination, buffer, { mode: 0o600 });

  const stats = {
    totalPlayers: Object.keys(playerStatsMap).length,
    totalWars: warSummary.length,
    totalAttacks: attackLog.length,
    totalDefenses: defenseLog.length
  };

  writeCache(cacheKey, { fileName, seasonId, clanTag: tag, stats });
  return {
    ok: true,
    url: makeDownloadUrl(fileName),
    seasonId,
    stats,
    partial: warData.partial,
    failedWars: warData.failedWars
  };
}

// ========== 战力排行 ==========

async function generateCWLPowerRanking(event) {
  const { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请提供 clanTag' };

  const warData = await fetchWarData(clanTag);
  if (!warData.ok) return warData;

  const { leagueGroup, seasonId, tag } = warData;

  const cacheKey = `cwlRanking:${tag}:${seasonId}`;
  const cached = readCache(cacheKey);
  if (cached && cached.ranking) {
    return {
      ok: true,
      ranking: cached.ranking,
      seasonId,
      cached: true,
      partial: warData.partial,
      failedWars: warData.failedWars
    };
  }

  const { playerStatsMap, warSummary } = aggregateWarData(warData);
  const ranking = calculatePowerRanking(playerStatsMap, warSummary);

  writeCache(cacheKey, { ranking, seasonId, clanTag: tag, ttl: '24h' });
  return {
    ok: true,
    ranking,
    seasonId,
    partial: warData.partial,
    failedWars: warData.failedWars
  };
}

function calculatePowerRanking(playerStatsMap, warSummary) {
  const players = Object.values(playerStatsMap);

  for (const p of players) {
    const avgDest = p.attackCount > 0 ? p.attackTotalDestruction / p.attackCount : 0;

    // 攻击分
    p.attackScore = (p.star3 * 100 + p.star2 * 60 + p.star1 * 30 + p.star0 * 0) + avgDest * 0.5;

    // 防守分（被3星=-100，被2星=-60，被1星=-30，防守成功=+80）
    const defenseSuccess = Math.max(0, p.defenseCount - p.defenseStar3 - p.defenseStar2 - p.defenseStar1);
    p.defenseScore = (p.defenseStar3 * -100 + p.defenseStar2 * -60 + p.defenseStar1 * -30) + defenseSuccess * 80;

    // 稳定性分（标准差越小越好）
    const std = calcStdDev(p.starsPerRound);
    p.stabilityScore = Math.max(0, 500 - std * 100);
    p.stabilityStdDev = std;

    // 总分
    p.powerScore = Math.round(p.attackScore + p.defenseScore + p.stabilityScore);

    // 摧毁率
    p.avgDestruction = p.attackCount > 0 ? Math.round(avgDest) : 0;
    p.avgDefenseDest = p.defenseCount > 0 ? Math.round(p.defenseTotalDestruction / p.defenseCount) : 0;
    p.totalStars = p.star3 * 3 + p.star2 * 2 + p.star1 * 1;
  }

  // 排行榜
  const sorted = [...players].sort((a, b) => b.powerScore - a.powerScore);
  const attackSorted = [...players].sort((a, b) => b.attackScore - a.attackScore);
  const defenseSorted = [...players].sort((a, b) => b.defenseScore - a.defenseScore);
  const stabilitySorted = [...players].sort((a, b) => b.stabilityScore - a.stabilityScore);

  // 胜率统计
  const wins = warSummary.filter(w => w.result === '胜利').length;
  const losses = warSummary.filter(w => w.result === '失败').length;
  const totalWars = warSummary.length;

  // 三星率统计
  let totalAttacks = 0;
  let total3Stars = 0;
  for (const p of players) {
    totalAttacks += p.attackCount;
    total3Stars += p.star3;
  }

  return {
    mvp: sorted[0] || null,
    bestAttacker: attackSorted[0] || null,
    bestDefender: defenseSorted[0] || null,
    mostStable: stabilitySorted[0] || null,
    worstPerformer: sorted[sorted.length - 1] || null,
    topAttackers: attackSorted.slice(0, 3),
    topDefenders: defenseSorted.slice(0, 3),
    topStable: stabilitySorted.slice(0, 3),
    stats: {
      wins, losses, totalWars,
      winRate: totalWars > 0 ? Math.round(wins / totalWars * 100) : 0,
      threeStarRate: totalAttacks > 0 ? Math.round(total3Stars / totalAttacks * 100) : 0,
      totalAttacks,
      total3Stars,
      totalPlayers: players.length
    },
    allPlayers: sorted
  };
}

function calcStdDev(arr) {
  if (!arr || arr.length <= 1) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((sum, v) => sum + (v - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

// ========== 分享卡片（返回 ranking 数据，客户端渲染图片） ==========

async function generateCWLShareCard(event) {
  const { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请提供 clanTag' };

  const warData = await fetchWarData(clanTag);
  if (!warData.ok) return warData;

  const { leagueGroup, seasonId, tag } = warData;

  const cacheKey = `cwlShareCard:${tag}:${seasonId}`;
  const cached = readCache(cacheKey);
  if (cached && cached.ranking) {
    return {
      ok: true,
      ranking: cached.ranking,
      mvp: cached.mvp || null,
      seasonId,
      cached: true,
      partial: warData.partial,
      failedWars: warData.failedWars
    };
  }

  const { playerStatsMap, warSummary } = aggregateWarData(warData);
  const ranking = calculatePowerRanking(playerStatsMap, warSummary);

  // 找到部落名
  let clanName = 'COC 部落';
  for (const c of (leagueGroup.clans || [])) {
    if (c.tag === tag) { clanName = c.name; break; }
  }

  ranking.clanName = clanName;

  writeCache(cacheKey, { ranking, mvp: ranking.mvp, seasonId, clanTag: tag });
  return {
    ok: true,
    ranking,
    mvp: ranking.mvp,
    seasonId,
    partial: warData.partial,
    failedWars: warData.failedWars
  };
}

// ========== Excel 构建函数 ==========

function buildSummarySheet(workbook, playerStatsMap) {
  const ws = workbook.addWorksheet('成员汇总', { properties: { defaultColWidth: 14 } });
  ws.columns = [
    { header: '玩家', key: 'name', width: 16 },
    { header: '标签', key: 'tag', width: 14 },
    { header: '出战次数', key: 'battlesAttended', width: 10 },
    { header: '攻击次数', key: 'attackCount', width: 10 },
    { header: '防守次数', key: 'defenseCount', width: 10 },
    { header: '进攻3星', key: 'star3', width: 10 },
    { header: '进攻2星', key: 'star2', width: 10 },
    { header: '进攻1星', key: 'star1', width: 10 },
    { header: '进攻0星', key: 'star0', width: 10 },
    { header: '防守3星', key: 'defenseStar3', width: 10 },
    { header: '防守2星', key: 'defenseStar2', width: 10 },
    { header: '防守1星', key: 'defenseStar1', width: 10 },
    { header: '防守0星', key: 'defenseStar0', width: 10 },
    { header: '平均进攻摧毁率', key: 'avgAttackDest', width: 16 },
    { header: '平均防守摧毁率', key: 'avgDefenseDest', width: 16 }
  ];
  styleHeaderRow(ws, 1, '2C3E50');
  const rows = Object.values(playerStatsMap).sort((a, b) => {
    if (b.star3 !== a.star3) return b.star3 - a.star3;
    if (b.attackCount !== a.attackCount) return b.attackCount - a.attackCount;
    return b.attackTotalDestruction - a.attackTotalDestruction;
  });
  for (const p of rows) {
    ws.addRow({
      name: p.name, tag: p.tag, battlesAttended: p.battlesAttended,
      attackCount: p.attackCount, defenseCount: p.defenseCount,
      star3: p.star3, star2: p.star2, star1: p.star1, star0: p.star0,
      defenseStar3: p.defenseStar3, defenseStar2: p.defenseStar2,
      defenseStar1: p.defenseStar1, defenseStar0: p.defenseStar0,
      avgAttackDest: p.attackCount > 0 ? (p.attackTotalDestruction / p.attackCount).toFixed(1) + '%' : '-',
      avgDefenseDest: p.defenseCount > 0 ? (p.defenseTotalDestruction / p.defenseCount).toFixed(1) + '%' : '-'
    });
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  autoColumnWidth(ws);
}

function buildAttackLogSheet(workbook, attackLog) {
  const ws = workbook.addWorksheet('进攻明细', { properties: { defaultColWidth: 14 } });
  ws.columns = [
    { header: '轮次', key: 'round', width: 8 },
    { header: '时间', key: 'time', width: 18 },
    { header: '攻击者', key: 'attackerName', width: 16 },
    { header: '攻击者标签', key: 'attackerTag', width: 14 },
    { header: '防守者', key: 'defenderName', width: 16 },
    { header: '防守者标签', key: 'defenderTag', width: 14 },
    { header: '星数', key: 'stars', width: 8 },
    { header: '摧毁率', key: 'destruction', width: 12 },
    { header: '战果', key: 'result', width: 10 }
  ];
  styleHeaderRow(ws, 1, '27AE60');
  for (const a of attackLog) {
    const row = ws.addRow({
      round: a.round, time: formatTime(a.time),
      attackerName: a.attackerName, attackerTag: a.attackerTag,
      defenderName: a.defenderName, defenderTag: a.defenderTag,
      stars: a.stars, destruction: a.destruction.toFixed(1) + '%',
      result: starResultText(a.stars)
    });
    colorStarCell(row, 9, a.stars);
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  autoColumnWidth(ws);
}

function buildDefenseLogSheet(workbook, defenseLog) {
  const ws = workbook.addWorksheet('防守明细', { properties: { defaultColWidth: 14 } });
  ws.columns = [
    { header: '轮次', key: 'round', width: 8 },
    { header: '时间', key: 'time', width: 18 },
    { header: '被攻击者', key: 'defenderName', width: 16 },
    { header: '被攻击者标签', key: 'defenderTag', width: 14 },
    { header: '攻击者', key: 'attackerName', width: 16 },
    { header: '攻击者标签', key: 'attackerTag', width: 14 },
    { header: '星数', key: 'stars', width: 8 },
    { header: '摧毁率', key: 'destruction', width: 12 },
    { header: '战果', key: 'result', width: 10 }
  ];
  styleHeaderRow(ws, 1, 'E74C3C');
  for (const d of defenseLog) {
    const row = ws.addRow({
      round: d.round, time: formatTime(d.time),
      defenderName: d.defenderName, defenderTag: d.defenderTag,
      attackerName: d.attackerName, attackerTag: d.attackerTag,
      stars: d.stars, destruction: d.destruction.toFixed(1) + '%',
      result: starResultText(d.stars)
    });
    colorDefenseCell(row, 9, d.stars);
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  autoColumnWidth(ws);
}

function buildWarSummarySheet(workbook, warSummary) {
  const ws = workbook.addWorksheet('War汇总', { properties: { defaultColWidth: 14 } });
  ws.columns = [
    { header: 'War编号', key: 'warIndex', width: 10 },
    { header: '轮次', key: 'round', width: 8 },
    { header: '对手部落', key: 'opponentName', width: 18 },
    { header: '对手标签', key: 'opponentTag', width: 14 },
    { header: '结果', key: 'result', width: 10 },
    { header: '我方星数', key: 'ourStars', width: 10 },
    { header: '我方摧毁率', key: 'ourDestruction', width: 12 },
    { header: '敌方星数', key: 'theirStars', width: 10 },
    { header: '敌方摧毁率', key: 'theirDestruction', width: 12 }
  ];
  styleHeaderRow(ws, 1, '2C3E50');
  for (const w of warSummary) {
    const row = ws.addRow({
      warIndex: w.warIndex, round: w.round,
      opponentName: w.opponentName, opponentTag: w.opponentTag,
      result: w.result,
      ourStars: w.ourStars, ourDestruction: w.ourDestruction.toFixed(1) + '%',
      theirStars: w.theirStars, theirDestruction: w.theirDestruction.toFixed(1) + '%'
    });
    const resultCell = row.getCell(5);
    if (w.result === '胜利') {
      resultCell.font = { bold: true, color: { argb: 'FF27AE60' } };
    } else if (w.result === '失败') {
      resultCell.font = { bold: true, color: { argb: 'FFE74C3C' } };
    } else {
      resultCell.font = { bold: true, color: { argb: 'FFF39C12' } };
    }
  }
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  autoColumnWidth(ws);
}

// ========== SQLite report cache / token ==========
function readCache(key) {
  try {
    const row = getDb().prepare('SELECT payload_json, expires_at_ms FROM cwl_report_cache WHERE cache_key=?').get(key);
    if (!row) return null;
    const value = parseJson(row.payload_json, null);
    if (!value || (row.expires_at_ms && row.expires_at_ms < Date.now())) return null;
    return value;
  } catch (err) {
    console.warn('report cache read failed:', err.message);
    return null;
  }
}

function writeCache(key, data) {
  const now = Date.now();
  try {
    getDb().prepare(`INSERT INTO cwl_report_cache(cache_key, eventId, payload_json, expires_at_ms, created_at, updated_at)
      VALUES (?, '', ?, ?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload_json=excluded.payload_json,
      expires_at_ms=excluded.expires_at_ms, updated_at=excluded.updated_at`).run(
      key, JSON.stringify(data), now + 24 * 60 * 60 * 1000, now, now);
  } catch (err) { console.error('report cache write failed:', err.message); }
}

function safeSegment(value) {
  const segment = String(value || '').replace(/[^A-Za-z0-9#_-]/g, '_').replace(/^#+/, '') || 'unknown';
  return segment.slice(0, 80);
}
function reportPath(name) {
  if (!/^[A-Za-z0-9_-]+\.xlsx$/.test(name)) throw new Error('非法报表文件名');
  return path.join(REPORT_ROOT, name);
}
function cleanupExpiredReports() {
  try {
    if (!fs.existsSync(REPORT_ROOT)) return;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const entry of fs.readdirSync(REPORT_ROOT, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.xlsx')) continue;
      const file = path.join(REPORT_ROOT, entry.name);
      if (fs.statSync(file).mtimeMs < cutoff) fs.unlinkSync(file);
    }
  } catch (err) { console.warn('report cleanup failed:', err.message); }
}
function makeDownloadUrl(fileName) {
  const expires = Date.now() + REPORT_TOKEN_TTL_MS;
  const token = createDownloadToken(fileName, expires);
  return `/api/cwlReportService/download?file=${encodeURIComponent(fileName)}&expires=${expires}&token=${token}`;
}
function createDownloadToken(fileName, expires) {
  const secret = process.env.TOKEN_SECRET || '';
  if (!secret) return '';
  return crypto.createHmac('sha256', secret).update(`${fileName}:${expires}`).digest('hex');
}
function verifyDownloadToken(fileName, expires, token) {
  if (!process.env.TOKEN_SECRET || !token || !/^\d+$/.test(String(expires)) || Number(expires) < Date.now() || Number(expires) > Date.now() + REPORT_TOKEN_TTL_MS + 1000) return false;
  const expected = Buffer.from(createDownloadToken(fileName, Number(expires)), 'hex');
  const supplied = Buffer.from(String(token), 'hex');
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}
function resolveDownload(fileName, expires, token) {
  if (!verifyDownloadToken(fileName, expires, token)) return null;
  try { const file = reportPath(fileName); return fs.existsSync(file) ? file : null; }
  catch { return null; }
}
function parseJson(value, fallback) { try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } }

module.exports = { cwlReportService, ACTIONS, resolveDownload };

// ========== 工具函数 ==========

function normalizeTag(tag) {
  tag = String(tag).trim();
  if (!tag.startsWith('#')) tag = '#' + tag;
  return tag;
}

function findRoundIndex(leagueGroup, warTag) {
  const rounds = leagueGroup.rounds || [];
  for (let i = 0; i < rounds.length; i++) {
    if ((rounds[i].warTags || []).includes(warTag)) return i + 1;
  }
  return 0;
}

function buildMemberNameMap(side, map) {
  if (!side || !side.members) return;
  for (const m of side.members) {
    if (m.tag && m.name) map[m.tag] = m.name;
  }
}

// ========== 样式工具 ==========

function styleHeaderRow(ws, rowNum, colorHex) {
  const row = ws.getRow(rowNum);
  row.height = 24;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + colorHex } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFCCCCCC' } } };
  });
}

function colorStarCell(row, col, stars) {
  const cell = row.getCell(col);
  if (stars === 3) cell.font = { bold: true, color: { argb: 'FFD4AC0D' } };
  else if (stars === 2) cell.font = { bold: true, color: { argb: 'FF27AE60' } };
  else if (stars === 1) cell.font = { color: { argb: 'FFE67E22' } };
  else cell.font = { color: { argb: 'FFE74C3C' } };
}

function colorDefenseCell(row, col, stars) {
  const cell = row.getCell(col);
  if (stars >= 3) cell.font = { bold: true, color: { argb: 'FFE74C3C' } };
  else if (stars === 2) cell.font = { color: { argb: 'FFE67E22' } };
  else if (stars === 1) cell.font = { color: { argb: 'FF27AE60' } };
  else cell.font = { bold: true, color: { argb: 'FF27AE60' } };
}

function starResultText(stars) {
  if (stars === 3) return '3星';
  if (stars === 2) return '2星';
  if (stars === 1) return '1星';
  return '0星';
}

function formatTime(cocTime) {
  if (!cocTime) return '';
  const str = String(cocTime);
  if (str.includes('-')) {
    const ms = Date.parse(str);
    if (!isNaN(ms)) return formatMsToBeijing(ms);
  }
  const match = str.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return str;
  const [, y, mo, d, h, mi, s] = match;
  const ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  return formatMsToBeijing(ms);
}

function formatMsToBeijing(ms) {
  const d = new Date(ms + 8 * 3600 * 1000);
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${mo}-${dd} ${hh}:${mm}`;
}

function autoColumnWidth(ws) {
  ws.columns.forEach((column) => {
    let maxLen = 0;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const val = cell.value ? String(cell.value) : '';
      let len = 0;
      for (const ch of val) {
        len += ch.charCodeAt(0) > 127 ? 2 : 1;
      }
      if (len > maxLen) maxLen = len;
    });
    column.width = Math.max(maxLen + 3, 10);
  });
}
