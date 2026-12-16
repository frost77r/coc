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

function todayKey() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date()); }
function normalizeLegend(raw) {
  if (!raw) return { sourceScope: 'empty', summary: {}, battles: [] };
  const key = todayKey();
  let usedKey = key, day = raw[key], isToday = !!day;
  if (!day && raw.days?.[key]) { day = raw.days[key]; isToday = true; }
  if (!day && raw.days && Object.keys(raw.days).length) {
    usedKey = Object.keys(raw.days).sort().at(-1);
    day = raw.days[usedKey];
  }
  if (!day || typeof day !== 'object') { day = raw; isToday = false; }
  const attacks = Array.isArray(day.attacks) ? day.attacks : null;
  const defenses = Array.isArray(day.defenses) ? day.defenses : null;
  const attackCount = attacks ? attacks.length : (day.attackCount ?? day.attacks ?? day.offense ?? day.num_attacks ?? 0);
  const defenseCount = defenses ? defenses.length : (day.defenseCount ?? day.defenses ?? day.defense ?? 0);
  const attackStars = day.attackStars ?? day.stars ?? 0;
  const defenseStars = day.defenseStars ?? 0;
  let trophyChange = day.trophyChange ?? 0;
  if (attacks) trophyChange = attacks.reduce((sum, item) => sum + (Number(item.change ?? item) || 0), 0) - (defenses || []).reduce((sum, item) => sum + (Number(item.change ?? item) || 0), 0);
  const summary = { date: usedKey, attackCount, defenseCount, attackStars, defenseStars,
    netStars: day.netStars ?? day.net ?? attackStars - defenseStars,
    attackDestructionAvg: day.attackDestructionAvg ?? day.destructionPercentage ?? day.destruction ?? 0,
    defenseDestructionAvg: day.defenseDestructionAvg ?? 0, trophyChange, rankChange: day.rankChange ?? 0 };
  if (!attackCount && !defenseCount && !trophyChange) return { sourceScope: 'empty', summary: {}, battles: [] };
  const diff = Math.abs(Date.parse(`${key}T00:00:00Z`) - Date.parse(`${usedKey}T00:00:00Z`)) / 86400000;
  return { sourceScope: isToday || diff <= 2 ? 'today' : 'latest_day', summary, battles: day.battles || [] };
}
function normalizeSeason(raw, player) {
  if (!raw) return { sourceScope: 'empty', summary: {}, battles: [] };
  let season = null, exact = false;
  if (raw.seasonId && String(raw.seasonId) === String(player.currentLeagueSeasonId)) { season = raw; exact = true; }
  else if (Array.isArray(raw.seasons)) { season = raw.seasons.find(item => String(item.seasonId) === String(player.currentLeagueSeasonId)) || null; exact = !!season; }
  if (!season && (raw.attackCount !== undefined || raw.attacks !== undefined || raw.net !== undefined)) season = raw;
  if (!season) return { sourceScope: 'currentSeason', summary: { attackCount: player.attackWins || 0, defenseCount: player.defenseWins || 0, attackStars: 0, defenseStars: 0, netStars: 0, attackDestructionAvg: 0, defenseDestructionAvg: 0, trophyChange: 0, rankChange: 0 }, battles: [] };
  const attackCount = season.attackCount ?? season.attacks ?? season.offense ?? 0;
  const defenseCount = season.defenseCount ?? season.defenses ?? season.defense ?? 0;
  const attackStars = season.attackStars ?? season.stars ?? 0, defenseStars = season.defenseStars ?? 0;
  const summary = { attackCount, defenseCount, attackStars, defenseStars, netStars: season.netStars ?? season.net ?? attackStars - defenseStars,
    attackDestructionAvg: season.attackDestructionAvg ?? season.destructionPercentage ?? season.destruction ?? 0,
    defenseDestructionAvg: season.defenseDestructionAvg ?? 0, trophyChange: season.trophyChange ?? 0, rankChange: season.rankChange ?? 0 };
  if (!attackCount && !defenseCount && !summary.trophyChange) return { sourceScope: 'empty', summary: {}, battles: [] };
  return { sourceScope: exact ? 'currentSeason' : 'third_party_current_or_recent', summary, battles: season.battles || [] };
}

async function clashKing(playerTag, endpoint) {
  if (!config.clashKingToken) return { ok: false, message: '后端未配置 CLASHKING_TOKEN 环境变量' };
  const encoded = encodeURIComponent(playerTag.startsWith('#') ? playerTag : `#${playerTag}`);
  try {
    const response = await fetch(`https://api.clashk.ing/player/${encoded}/${endpoint}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${config.clashKingToken}` },
      signal: AbortSignal.timeout(10000),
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
  const endpoint = type === 'legend_1' ? 'legends' : 'stats';
  const fetched = await clashKing(tag, endpoint);
  if (!fetched.ok) {
    if (cached) return { ...cached, stale: true };
    return { playerTag: tag, playerName: player.name || name, type, trophies: player.trophies || 0, leagueName: player.league?.name || '', leagueTierName: player.leagueTier?.name || '', currentLeagueSeasonId: player.currentLeagueSeasonId || 0, currentLeagueGroupTag: player.currentLeagueGroupTag || '', sourceScope: 'empty', stale: false, summary: {}, isEmpty: true, error: fetched.message };
  }
  const parsed = type === 'legend_1' ? normalizeLegend(fetched.data) : normalizeSeason(fetched.data, player);
  const result = { playerTag: tag, playerName: player.name || name, type, trophies: player.trophies || 0,
    leagueName: player.league?.name || '', leagueTierName: player.leagueTier?.name || '',
    currentLeagueSeasonId: player.currentLeagueSeasonId || 0, currentLeagueGroupTag: player.currentLeagueGroupTag || '',
    sourceScope: parsed.sourceScope, stale: false, summary: parsed.summary, isEmpty: parsed.sourceScope === 'empty' };
  const record = { ...result, raw: fetched.data, fetchedAt: now };
  database().prepare(`INSERT INTO player_rank_battle_cache(cache_key,playerTag,payload_json,expires_at_ms,created_at,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(cache_key) DO UPDATE SET playerTag=excluded.playerTag,payload_json=excluded.payload_json,expires_at_ms=excluded.expires_at_ms,updated_at=excluded.updated_at`)
    .run(cacheKey, tag, JSON.stringify(record), now + CACHE_TTL, now, now);
  return result;
}

async function getLeagueOverview(e) {
  if (!e.eventId) return { ok: false, message: 'Missing eventId' };
  const signups = database().prepare("SELECT playerTag,playerName FROM cwl_signups WHERE eventId=? AND adminReviewStatus='approved' ORDER BY created_at").all(e.eventId);
  const legendOnePlayers = [], otherRankedPlayers = [];
  let staleCount = 0, emptyCount = 0;
  for (let i = 0; i < signups.length; i += 5) {
    await Promise.all(signups.slice(i, i + 5).map(async signup => {
      const result = await processPlayer(signup.playerTag, signup.playerName || '未知', e.eventId, !!e.forceRefresh);
      if (!result) { emptyCount++; return; }
      if (result.isEmpty) emptyCount++;
      if (result.stale) staleCount++;
      (result.type === 'legend_1' ? legendOnePlayers : otherRankedPlayers).push(result);
    }));
  }
  legendOnePlayers.sort((a, b) => b.trophies - a.trophies);
  otherRankedPlayers.sort((a, b) => b.trophies - a.trophies);
  return { ok: true, eventId: e.eventId, updatedAt: new Date(), summary: { totalPlayers: signups.length, legendOneCount: legendOnePlayers.length, otherRankedCount: otherRankedPlayers.length, emptyCount, staleCount }, legendOnePlayers, otherRankedPlayers };
}
async function getPlayerOverview(e) {
  if (!e.playerTag) return { ok: false, message: 'Missing playerTag' };
  const tag = String(e.playerTag).trim().startsWith('#') ? String(e.playerTag).trim() : `#${String(e.playerTag).trim()}`;
  const data = await processPlayer(tag, '未知', 'single_player', !!e.forceRefresh);
  if (!data) return { ok: false, message: 'Failed to fetch player info' };
  return { ok: true, playerTag: tag, updatedAt: new Date(), data };
}
async function leagueBattleService(ctx) {
  const e = ctx.data || {};
  try {
    if (ctx.action === 'health') return { ok: true, service: 'leagueBattleService' };
    if (ctx.action === 'getLeagueRankBattleOverview') return await getLeagueOverview(e);
    if (ctx.action === 'getPlayerRankBattleOverview') return await getPlayerOverview(e);
    return { ok: false, message: `未知 action: ${ctx.action}` };
  } catch (err) {
    console.error('leagueBattleService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}
module.exports = { leagueBattleService };
