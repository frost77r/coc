// cwlReportService 云函数
// CWL 联赛报表 + 战力排行 + 分享卡片

const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const CACHE_COL = 'cwl_report_cache';

// ========== 入口 ==========

exports.main = async (event) => {
  const { action } = event;
  try {
    switch (action) {
      case 'getCwlReportStatus': return await getCwlReportStatus(event);
      case 'generateCWLReport': return await generateCWLReport(event);
      case 'generateCWLPowerRanking': return await generateCWLPowerRanking(event);
      case 'generateCWLShareCard': return await generateCWLShareCard(event);
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cwlReportService error:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== CWL 状态检查 ==========

/**
 * 查询数据库判断该部落是否有已结束的 CWL
 * 通过 cwl_events 集合查询（不依赖实时 API）
 */
async function getCwlReportStatus(event) {
  const { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请提供 clanTag' };

  const tag = normalizeTag(clanTag);

  try {
    // 方式1：该部落作为赛事创建者
    const res1 = await db.collection('cwl_events').where({
      clanTag: tag,
      status: 'closed'
    }).orderBy('createdAt', 'desc').limit(1).get();

    if (res1.data && res1.data.length > 0) {
      const evt = res1.data[0];
      return {
        ok: true, ended: true,
        seasonId: evt.season || '',
        eventName: evt.title || '',
        eventId: evt._id
      };
    }

    // 方式2：该部落在多部落赛事的 clanTags 列表中
    const res2 = await db.collection('cwl_events').where({
      clanTags: tag,
      status: 'closed'
    }).orderBy('createdAt', 'desc').limit(1).get();

    if (res2.data && res2.data.length > 0) {
      const evt = res2.data[0];
      return {
        ok: true, ended: true,
        seasonId: evt.season || '',
        eventName: evt.title || '',
        eventId: evt._id
      };
    }

    return { ok: true, ended: false };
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
async function fetchWarData(clanTag) {
  const tag = normalizeTag(clanTag);

  const groupRes = await clashRequest(`/clans/${encodeTag(tag)}/currentwar/leaguegroup`);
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

  const warResults = [];
  for (const wTag of allWarTags) {
    const res = await clashRequest(`/clanwarleague/wars/${encodeTag(wTag)}`);
    if (res.ok && res.data) {
      warResults.push({ warTag: wTag, war: res.data });
    }
  }
  if (warResults.length === 0) {
    return { ok: false, message: '无法获取任何对战详情' };
  }

  return { ok: true, leagueGroup, warResults, seasonId, tag, allWarTags };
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

  const warData = await fetchWarData(clanTag);
  if (!warData.ok) return warData;

  const { leagueGroup, seasonId, tag } = warData;

  const cacheKey = `cwlReport:${tag}:${seasonId}`;
  const cached = await db.collection(CACHE_COL).where({ key: cacheKey }).limit(1).get();
  if (cached.data && cached.data.length > 0 && cached.data[0].fileID) {
    const urlRes = await cloud.getTempFileURL({ fileList: [cached.data[0].fileID] });
    if (urlRes.fileList && urlRes.fileList[0] && urlRes.fileList[0].tempFileURL) {
      return {
        ok: true, url: urlRes.fileList[0].tempFileURL,
        seasonId, stats: cached.data[0].stats, cached: true
      };
    }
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

  const buffer = await workbook.xlsx.writeBuffer();
  const fileName = `cwl-report/${tag}/${seasonId}.xlsx`;
  const uploadRes = await cloud.uploadFile({ cloudPath: fileName, fileContent: buffer });
  if (!uploadRes.fileID) return { ok: false, message: '文件上传失败' };

  const stats = {
    totalPlayers: Object.keys(playerStatsMap).length,
    totalWars: warSummary.length,
    totalAttacks: attackLog.length,
    totalDefenses: defenseLog.length
  };

  await upsertCache(cacheKey, { fileID: uploadRes.fileID, seasonId, clanTag: tag, stats });

  const urlRes = await cloud.getTempFileURL({ fileList: [uploadRes.fileID] });
  const downloadUrl = (urlRes.fileList && urlRes.fileList[0]) ? urlRes.fileList[0].tempFileURL : '';

  return { ok: true, url: downloadUrl, fileID: uploadRes.fileID, seasonId, stats };
}

// ========== 战力排行 ==========

async function generateCWLPowerRanking(event) {
  const { clanTag } = event;
  if (!clanTag) return { ok: false, message: '请提供 clanTag' };

  const warData = await fetchWarData(clanTag);
  if (!warData.ok) return warData;

  const { leagueGroup, seasonId, tag } = warData;

  const cacheKey = `cwlRanking:${tag}:${seasonId}`;
  const cached = await db.collection(CACHE_COL).where({ key: cacheKey }).limit(1).get();
  if (cached.data && cached.data.length > 0 && cached.data[0].ranking) {
    return { ok: true, ranking: cached.data[0].ranking, seasonId, cached: true };
  }

  const { playerStatsMap, warSummary } = aggregateWarData(warData);
  const ranking = calculatePowerRanking(playerStatsMap, warSummary);

  await upsertCache(cacheKey, { ranking, seasonId, clanTag: tag, ttl: '24h' });

  return { ok: true, ranking, seasonId };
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
  const cached = await db.collection(CACHE_COL).where({ key: cacheKey }).limit(1).get();
  if (cached.data && cached.data.length > 0 && cached.data[0].ranking) {
    return {
      ok: true,
      ranking: cached.data[0].ranking,
      mvp: cached.data[0].mvp || null,
      seasonId, cached: true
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

  await upsertCache(cacheKey, {
    ranking,
    mvp: ranking.mvp,
    seasonId, clanTag: tag
  });

  return { ok: true, ranking, mvp: ranking.mvp, seasonId };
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

// ========== 缓存工具 ==========

async function upsertCache(key, data) {
  try {
    const existing = await db.collection(CACHE_COL).where({ key }).limit(1).get();
    if (existing.data && existing.data.length > 0) {
      await db.collection(CACHE_COL).doc(existing.data[0]._id).update({
        data: { ...data, updatedAt: db.serverDate() }
      });
    } else {
      await db.collection(CACHE_COL).add({
        data: { key, ...data, createdAt: db.serverDate() }
      });
    }
  } catch (e) {
    console.error('缓存写入失败:', e);
  }
}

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
