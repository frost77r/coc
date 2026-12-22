'use strict';

const { getDb } = require('../db');
const { encodeTag, clashRequest } = require('../clashClient');
const config = require('../config');

const LEGEND_ID = 29000022;
const LEGEND_TIER_ID = 105000036;
const CACHE_TTL = 5 * 60 * 1000;
const parse = (value, fallback) => { try { return value == null ? fallback : JSON.parse(value); } catch { return fallback; } };
const database = () => typeof getDb === 'function' ? getDb() : getDb;

function rankType(player) {
  const leagueName = player.league?.name || '';
  const tierName = player.leagueTier?.name || '';
  return player.leagueTier?.id === LEGEND_TIER_ID || player.league?.id === LEGEND_ID || /legend/i.test(tierName) || /legend/i.test(leagueName)
    ? 'legend_1' : 'other_ranked';
}

function todayKey() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function emptyResult() { return { sourceScope: 'empty', summary: {}, battles: [] }; }
function normalizeLegendSeason(raw) {
  const stats = raw?.stats;
  if (!stats) return emptyResult();
  const offenseStars = stats.offenseStars || {};
  const defenseStars = stats.defenseStars || {};
  const attackStars = Number(offenseStars.one || 0) + Number(offenseStars.two || 0) * 2 + Number(offenseStars.three || 0) * 3;
  const defenseStarsTotal = Number(defenseStars.one || 0) + Number(defenseStars.two || 0) * 2 + Number(defenseStars.three || 0) * 3;
  const summary = {
    date: raw.seasonStart || todayKey(), attackCount: Number(stats.attacks) || 0, defenseCount: Number(stats.defenses) || 0,
    attackStars, defenseStars: defenseStarsTotal, netStars: attackStars - defenseStarsTotal,
    attackDestructionAvg: Number(stats.averageOffense) || 0, defenseDestructionAvg: Number(stats.averageDefense) || 0,
    trophyChange: 0, rankChange: 0
  };
  return { sourceScope: 'currentSeason', summary, battles: [] };
}
function normalizeLegendDay(raw, dayKey) {
  if (!raw || (!Array.isArray(raw.attacks) && !Array.isArray(raw.defenses))) return emptyResult();
  const attacks = raw.attacks || [], defenses = raw.defenses || [];
  const attackStars = attacks.reduce((sum, battle) => sum + (Number(battle.stars) || 0), 0);
  const defenseStars = defenses.reduce((sum, battle) => sum + (Number(battle.stars) || 0), 0);
  const attackDestructionAvg = attacks.length ? attacks.reduce((sum, battle) => sum + (Number(battle.destructionPercentage) || 0), 0) / attacks.length : 0;
  const defenseDestructionAvg = defenses.length ? defenses.reduce((sum, battle) => sum + (Number(battle.destructionPercentage) || 0), 0) / defenses.length : 0;
  const trophyChange = (Number(raw.attackTrophies) || 0) + (Number(raw.defenseTrophies) || 0);
  const summary = { date: raw.day || dayKey, attackCount: attacks.length, defenseCount: defenses.length, attackStars, defenseStars,
    netStars: attackStars - defenseStars, attackDestructionAvg, defenseDestructionAvg, trophyChange, rankChange: 0 };
  if (!attacks.length && !defenses.length && !trophyChange) return emptyResult();
  const battles = attacks.map(battle => ({ ...battle, attack: true, battleType: 'legend', time: battle.time, opponentPlayerTag: battle.opponent?.tag || '', opponentName: battle.opponent?.name || '', armyShareCode: battle.shareCode || '' }))
    .concat(defenses.map(battle => ({ ...battle, attack: false, battleType: 'legend', time: battle.time, opponentPlayerTag: battle.opponent?.tag || '', opponentName: battle.opponent?.name || '', armyShareCode: battle.shareCode || '' })));
  return { sourceScope: 'today', summary, battles };
}
function normalizeRanked(raw, player) {
  const attacks = Array.isArray(raw?.attacks) ? raw.attacks : [];
  const defenses = Array.isArray(raw?.defenses) ? raw.defenses.filter(item => !item.automatic) : [];
  if (!attacks.length && !defenses.length) return emptyResult();
  const attackStars = attacks.reduce((sum, battle) => sum + (Number(battle.stars) || 0), 0);
  const defenseStars = defenses.reduce((sum, battle) => sum + (Number(battle.stars) || 0), 0);
  const avg = list => list.length ? list.reduce((sum, battle) => sum + (Number(battle.destructionPercentage) || 0), 0) / list.length : 0;
  const summary = { date: raw.seasonId || player.currentLeagueSeasonId || '', attackCount: Number(raw.registeredAttacks) || attacks.length,
    defenseCount: Number(raw.registeredDefenses) || defenses.length, attackStars, defenseStars, netStars: attackStars - defenseStars,
    attackDestructionAvg: avg(attacks), defenseDestructionAvg: avg(defenses),
    trophyChange: (Number(raw.attackTrophies) || 0) + (Number(raw.defenseTrophies) || 0), rankChange: 0 };
  const battles = attacks.map(battle => ({ ...battle, attack: true, battleType: 'ranked', time: battle.time, opponentPlayerTag: battle.opponent?.tag || '', opponentName: battle.opponent?.name || '', armyShareCode: battle.shareCode || '' }))
    .concat(defenses.map(battle => ({ ...battle, attack: false, battleType: 'ranked', time: battle.time, opponentPlayerTag: battle.opponent?.tag || '', opponentName: battle.opponent?.name || '', armyShareCode: battle.shareCode || '' })));
  return { sourceScope: 'currentSeason', summary, battles };
}

async function clashKing(playerTag, endpoint) {
  const encoded = encodeURIComponent(playerTag.startsWith('#') ? playerTag : `#${playerTag}`);
  try {
    const headers = { Accept: 'application/json' };
    if (config.clashKingToken) headers.Authorization = `Bearer ${config.clashKingToken}`;
    const response = await fetch(`https://api.clashk.ing/v2/player/${encoded}/${endpoint}`, {
      headers, signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return { ok: false, status: response.status, message: `ClashKing 请求失败 (${response.status})` };
    return { ok: true, data: await response.json() };
  } catch (err) {
    return { ok: false, message: err?.name === 'TimeoutError' ? 'ClashKing 请求超时' : 'ClashKing 网络请求失败' };
  }
}

function readPlayerInfo(tag) {
  const row = database().prepare('SELECT playerName,payload_json FROM player_info WHERE playerTag=?').get(tag);
  return row ? { ...parse(row.payload_json, {}), playerName: row.playerName || parse(row.payload_json, {}).playerName } : null;
}
async function getPlayer(tag) {
  const cached = readPlayerInfo(tag);
  if (cached) return cached;
  const response = await clashRequest(`/players/${encodeTag(tag)}`);
  if (!response.ok || !response.data) return null;
  const player = response.data;
  const time = Date.now();
  database().prepare(`INSERT INTO player_info(playerTag,playerName,payload_json,fetched_at_ms,created_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(playerTag) DO UPDATE SET playerName=excluded.playerName,payload_json=excluded.payload_json,fetched_at_ms=excluded.fetched_at_ms,updated_at=excluded.updated_at`)
    .run(player.tag || tag, player.name || '', JSON.stringify(player), time, time, time);
  return player;
}

async function processPlayer(tag, name, eventId, forceRefresh) {
  const player = await getPlayer(tag);
  if (!player) return null;
  const type = rankType(player), cacheKey = `${eventId}:${tag}`;
  const row = database().prepare('SELECT payload_json,expires_at_ms FROM player_rank_battle_cache WHERE cache_key=?').get(cacheKey);
  const cached = row ? parse(row.payload_json, {}) : null;
  const now = Date.now();
  if (cached && !forceRefresh && row.expires_at_ms > now) return { ...cached, stale: false };
  const seasonId = String(player.currentLeagueSeasonId || '');
  let fetched;
  if (type === 'legend_1') {
    const dayKey = todayKey();
    const [season, day] = await Promise.all([
      clashKing(tag, 'legend/season'), clashKing(tag, `legend/${encodeURIComponent(dayKey)}/battlelog`)
    ]);
    fetched = season.ok ? { ok: true, data: { season: season.data, day: day.ok ? day.data : null } } : season;
  } else if (seasonId) {
    fetched = await clashKing(tag, `ranked/${encodeURIComponent(seasonId)}/battlelog`);
  } else {
    fetched = { ok: false, message: '当前玩家没有排位赛季标识' };
  }
  if (!fetched.ok) {
    if (cached) return { ...cached, stale: true };
    return { playerTag: tag, playerName: player.name || name, type, trophies: player.trophies || 0, leagueName: player.league?.name || '', leagueTierName: player.leagueTier?.name || '', currentLeagueSeasonId: player.currentLeagueSeasonId || 0, currentLeagueGroupTag: player.currentLeagueGroupTag || '', sourceScope: 'empty', stale: false, summary: {}, battles: [], isEmpty: true, error: fetched.message };
  }
  let parsed;
  if (type === 'legend_1') {
    parsed = normalizeLegendDay(fetched.data.day, todayKey());
    if (parsed.sourceScope === 'empty') parsed = normalizeLegendSeason(fetched.data.season);
  } else parsed = normalizeRanked(fetched.data, player);
  const result = { playerTag: tag, playerName: player.name || name, type, trophies: player.trophies || 0,
    leagueName: player.league?.name || '', leagueTierName: player.leagueTier?.name || '',
    currentLeagueSeasonId: player.currentLeagueSeasonId || 0, currentLeagueGroupTag: player.currentLeagueGroupTag || '',
    sourceScope: parsed.sourceScope, stale: false, summary: parsed.summary, battles: parsed.battles, isEmpty: parsed.sourceScope === 'empty' };
  const record = { ...result, raw: fetched.data, fetchedAt: now };
  database().prepare(`INSERT INTO player_rank_battle_cache(cache_key,playerTag,payload_json,expires_at_ms,created_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET playerTag=excluded.playerTag,payload_json=excluded.payload_json,expires_at_ms=excluded.expires_at_ms,updated_at=excluded.updated_at`)
    .run(cacheKey, tag, JSON.stringify(record), now + CACHE_TTL, now, now);
  return result;
}

async function getLeagueOverview(e, openid) {
  if (!e.eventId) return { ok: false, message: 'Missing eventId' };
  const event = database().prepare('SELECT _openid,groupId FROM cwl_events WHERE id=?').get(e.eventId);
  if (!event) return { ok: false, message: '赛事不存在' };
  let allowed = event._openid === openid;
  let member = null;
  if (event.groupId) {
    member = database().prepare("SELECT role FROM clan_group_members WHERE groupId=? AND _openid=? AND status='active'").get(event.groupId, openid);
    allowed = !!member;
  }
  if (!allowed) return { ok: false, message: '无权查看此赛事战况' };
  if (e.forceRefresh && event.groupId && !['leader', 'deputy'].includes(member?.role)) return { ok: false, message: '仅首领或副手可强制刷新战况' };
  const offset = Math.max(0, Math.min(10000, Number(e.offset) || 0));
  const limit = Math.max(1, Math.min(100, Number(e.limit) || 100));
  const signups = database().prepare("SELECT playerTag,playerName FROM cwl_signups WHERE eventId=? AND adminReviewStatus='approved' ORDER BY created_at LIMIT ? OFFSET ?").all(e.eventId, limit, offset);
  if (e.forceRefresh && signups.length > 20) return { ok: false, message: '强制刷新最多处理 20 名玩家，请分页刷新' };
  const legendOnePlayers = [], otherRankedPlayers = [];
  let staleCount = 0, emptyCount = 0;
  for (let i = 0; i < signups.length; i += 5) {
    await Promise.all(signups.slice(i, i + 5).map(async signup => {
      try {
        const result = await processPlayer(signup.playerTag, signup.playerName || '未知', e.eventId, !!e.forceRefresh);
        if (!result) { emptyCount++; return; }
        if (result.isEmpty) emptyCount++;
        if (result.stale) staleCount++;
        (result.type === 'legend_1' ? legendOnePlayers : otherRankedPlayers).push(result);
      } catch (err) {
        console.error('leagueBattleService 玩家处理失败:', err?.name || 'Error');
        emptyCount++;
      }
    }));
  }
  legendOnePlayers.sort((a, b) => b.trophies - a.trophies);
  otherRankedPlayers.sort((a, b) => b.trophies - a.trophies);
  return { ok: true, eventId: e.eventId, updatedAt: new Date(), summary: { totalPlayers: signups.length, legendOneCount: legendOnePlayers.length, otherRankedCount: otherRankedPlayers.length, emptyCount, staleCount }, legendOnePlayers, otherRankedPlayers };
}
async function getPlayerOverview(e, openid) {
  if (!e.playerTag) return { ok: false, message: 'Missing playerTag' };
  const tag = String(e.playerTag).trim().startsWith('#') ? String(e.playerTag).trim() : `#${String(e.playerTag).trim()}`;
  const binding = database().prepare('SELECT 1 FROM coc_player_bindings WHERE _openid=? AND playerTag=? LIMIT 1').get(openid, tag);
  if (!binding) return { ok: false, message: '只能查看已绑定的玩家战况' };
  if (e.forceRefresh) return { ok: false, message: '单玩家战况暂不支持强制刷新' };
  try {
    const data = await processPlayer(tag, '未知', 'single_player', false);
    if (!data) return { ok: false, message: 'Failed to fetch player info' };
    return { ok: true, playerTag: tag, updatedAt: new Date(), data };
  } catch (err) {
    console.error('leagueBattleService 单玩家处理失败:', err?.name || 'Error');
    return { ok: true, playerTag: tag, updatedAt: new Date(), data: { playerTag: tag, playerName: '未知', type: 'other_ranked', sourceScope: 'empty', stale: false, summary: {}, battles: [], isEmpty: true, error: '查询玩家战绩失败' } };
  }
}
async function leagueBattleService(ctx) {
  const e = ctx.data || {};
  try {
    if (ctx.action === 'health') return { ok: true, service: 'leagueBattleService' };
    if (ctx.action === 'getLeagueRankBattleOverview') return await getLeagueOverview(e, ctx.openid);
    if (ctx.action === 'getPlayerRankBattleOverview') return await getPlayerOverview(e, ctx.openid);
    return { ok: false, message: `未知 action: ${ctx.action}` };
  } catch (err) {
    console.error('leagueBattleService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}
module.exports = { leagueBattleService };
