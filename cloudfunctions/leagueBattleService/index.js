const cloud = require('wx-server-sdk');
const { getPlayerLegends, getPlayerStats } = require('./services/clashKingClient');
const { clashRequest } = require('./services/clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const CACHE_COLLECTION = 'player_rank_battle_cache';
const PLAYER_INFO_COL = 'playerInfo'; // to fetch existing player info if available

function getPlayerRankType(player) {
  const leagueName = player.league?.name || "";
  const tierName = player.leagueTier?.name || "";
  const tierId = player.leagueTier?.id;
  const leagueId = player.league?.id;

  if (
    tierId === 105000036 ||
    leagueId === 29000022 ||
    /Legend League/i.test(tierName) ||
    /Legend/i.test(tierName) ||
    /Legend League/i.test(leagueName) ||
    /Legend/i.test(leagueName)
  ) {
    return "legend_1";
  }

  return "other_ranked";
}

function getTodayDateKey() {
  // Use UTC+8 for Beijing Time
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  const beijing = new Date(utc + (3600000 * 8));
  const year = beijing.getFullYear();
  const month = String(beijing.getMonth() + 1).padStart(2, '0');
  const day = String(beijing.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeLegendTodayData(raw, player) {
  if (!raw) return { sourceScope: "empty", summary: {}, battles: [] };

  const todayKey = getTodayDateKey();
  let todayData = null;
  let usedDateKey = todayKey;
  let isToday = true;

  if (raw[todayKey]) {
    todayData = raw[todayKey];
  } else if (raw.days && raw.days[todayKey]) {
    todayData = raw.days[todayKey];
  } else if (raw.days && Object.keys(raw.days).length > 0) {
    // Fallback to the latest available day
    const sortedDays = Object.keys(raw.days).sort((a, b) => (a < b ? 1 : -1));
    usedDateKey = sortedDays[0];
    todayData = raw.days[usedDateKey];
    isToday = false;
  } else {
    todayData = raw;
    isToday = false;
  }

  if (!todayData || (typeof todayData !== 'object')) {
    return { sourceScope: "empty", summary: {}, battles: [] };
  }

  // Compatible reading
  // In ClashKing's `days` object, attacks might be an array, or num_attacks
  let attackCount = todayData.attackCount ?? todayData.attacks ?? todayData.offense ?? todayData.num_attacks ?? 0;
  let defenseCount = todayData.defenseCount ?? todayData.defenses ?? todayData.defense ?? 0;
  
  if (Array.isArray(todayData.attacks)) {
    attackCount = todayData.attacks.length;
  }
  if (Array.isArray(todayData.defenses)) {
    defenseCount = todayData.defenses.length;
  }

  // Calculate stars and destruction if we have arrays of attacks/defenses, but ClashKing usually only provides trophy changes.
  // We'll extract what we can.
  let attackStars = todayData.attackStars ?? todayData.stars ?? 0;
  let defenseStars = todayData.defenseStars ?? 0;
  
  let netStars = todayData.netStars ?? todayData.net ?? (attackStars - defenseStars);
  let attackDestructionAvg = todayData.attackDestructionAvg ?? todayData.destructionPercentage ?? todayData.destruction ?? 0;
  let defenseDestructionAvg = todayData.defenseDestructionAvg ?? 0;
  
  // Calculate trophy change
  let trophyChange = todayData.trophyChange ?? 0;
  if (Array.isArray(todayData.attacks)) {
    const atkGained = todayData.attacks.reduce((sum, val) => sum + (Number(val.change || val) || 0), 0);
    const defLost = Array.isArray(todayData.defenses) ? todayData.defenses.reduce((sum, val) => sum + (Number(val.change || val) || 0), 0) : 0;
    trophyChange = atkGained - defLost;
  }

  const rankChange = todayData.rankChange ?? 0;
  const battles = todayData.battles || [];

  if (attackCount === 0 && defenseCount === 0 && trophyChange === 0) {
    return { sourceScope: "empty", summary: {}, battles: [] };
  }

  // Timezone check: if it's within 1-2 days, we treat it as 'today' for display purposes
  // Because ClashKing uses UTC/Finland time and Legend Days reset at 05:00 UTC.
  const todayTimestamp = new Date(todayKey).getTime();
  const usedTimestamp = new Date(usedDateKey).getTime();
  const diffDays = Math.abs(todayTimestamp - usedTimestamp) / (1000 * 3600 * 24);
  if (diffDays <= 2) {
    isToday = true;
  }

  return {
    sourceScope: isToday ? "today" : "latest_day",
    summary: {
      date: usedDateKey,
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
    battles
  };
}

function normalizeCurrentSeasonRankedData(raw, player) {
  if (!raw) return { sourceScope: "empty", summary: {}, battles: [] };

  let seasonData = null;
  let isExactSeason = false;
  let isRecent = false;

  const currentSeasonId = player.currentLeagueSeasonId;

  if (raw) {
    if (raw.seasonId && String(raw.seasonId) === String(currentSeasonId)) {
      seasonData = raw;
      isExactSeason = true;
    } else if (raw.seasons && Array.isArray(raw.seasons)) {
      const matched = raw.seasons.find(s => String(s.seasonId) === String(currentSeasonId));
      if (matched) {
        seasonData = matched;
        isExactSeason = true;
      }
    }

    if (!seasonData) {
      if (raw.attackCount !== undefined || raw.attacks !== undefined || raw.net !== undefined) {
        seasonData = raw;
        isRecent = true;
      }
    }
  }

  if (!seasonData) {
    // 终极兜底：如果第三方完全查不到该玩家赛季数据，直接使用官方 API 返回的胜场数
    return {
      sourceScope: "currentSeason",
      summary: {
        attackCount: player.attackWins || 0,
        defenseCount: player.defenseWins || 0,
        attackStars: 0,
        defenseStars: 0,
        netStars: 0,
        attackDestructionAvg: 0,
        defenseDestructionAvg: 0,
        trophyChange: 0,
        rankChange: 0
      },
      battles: []
    };
  }

  const attackCount = seasonData.attackCount ?? seasonData.attacks ?? seasonData.offense ?? 0;
  const defenseCount = seasonData.defenseCount ?? seasonData.defenses ?? seasonData.defense ?? 0;
  const attackStars = seasonData.attackStars ?? seasonData.stars ?? 0;
  const defenseStars = seasonData.defenseStars ?? 0;
  const netStars = seasonData.netStars ?? seasonData.net ?? (attackStars - defenseStars);
  const attackDestructionAvg = seasonData.attackDestructionAvg ?? seasonData.destructionPercentage ?? seasonData.destruction ?? 0;
  const defenseDestructionAvg = seasonData.defenseDestructionAvg ?? 0;
  const trophyChange = seasonData.trophyChange ?? 0;
  const rankChange = seasonData.rankChange ?? 0;
  const battles = seasonData.battles || [];

  if (attackCount === 0 && defenseCount === 0 && trophyChange === 0) {
    return { sourceScope: "empty", summary: {}, battles: [] };
  }

  return {
    sourceScope: isExactSeason ? "currentSeason" : "third_party_current_or_recent",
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
    battles
  };
}

async function getPlayerBasicInfo(playerTag) {
  try {
    const existing = await db.collection(PLAYER_INFO_COL).where({ playerTag }).limit(1).get();
    if (existing.data && existing.data.length > 0) {
      const p = existing.data[0].data || existing.data[0];
      // If it's less than 1 hour old, return it (we need fresh league/trophies, so maybe official api is better)
      // Actually the prompt says: "优先读取项目现有缓存。缓存没有时调用官方 API"
      return p;
    }
  } catch (err) {}

  const res = await clashRequest(`/players/${encodeURIComponent(playerTag)}`);
  if (res.ok && res.data) {
    return res.data;
  }
  return null;
}

async function processSinglePlayerRankBattle(playerTag, playerName, eventId, forceRefresh) {
  const player = await getPlayerBasicInfo(playerTag);
  if (!player) {
    return null;
  }

  const type = getPlayerRankType(player);
  let cacheDoc = null;

  try {
    const cacheRes = await db.collection(CACHE_COLLECTION).where({ eventId, playerTag }).limit(1).get();
    if (cacheRes.data && cacheRes.data.length > 0) {
      cacheDoc = cacheRes.data[0];
    }
  } catch (err) {}

  const now = Date.now();
  let useCache = false;
  let stale = false;

  if (cacheDoc && !forceRefresh) {
    if (cacheDoc.expireAt > now) {
      useCache = true;
    } else {
      stale = true;
    }
  }

  let sourceScope = "empty";
  let summary = {};
  let rawData = null;

  if (useCache) {
    sourceScope = cacheDoc.sourceScope;
    summary = cacheDoc.summary || {};
  } else {
    // Fetch new data
    if (type === "legend_1") {
      rawData = await getPlayerLegends(playerTag);
      if (rawData) {
        const parsed = normalizeLegendTodayData(rawData, player);
        sourceScope = parsed.sourceScope;
        summary = parsed.summary;
        stale = false;
      } else if (cacheDoc) {
        sourceScope = cacheDoc.sourceScope;
        summary = cacheDoc.summary || {};
        stale = true;
      }
    } else {
      rawData = await getPlayerStats(playerTag);
      if (rawData) {
        const parsed = normalizeCurrentSeasonRankedData(rawData, player);
        sourceScope = parsed.sourceScope;
        summary = parsed.summary;
        stale = false;
      } else if (cacheDoc) {
        sourceScope = cacheDoc.sourceScope;
        summary = cacheDoc.summary || {};
        stale = true;
      }
    }

    // Save to cache
    if (rawData) {
      const doc = {
        eventId,
        playerTag,
        playerName: player.name || playerName,
        type,
        leagueName: player.league?.name || '',
        leagueTierName: player.leagueTier?.name || '',
        trophies: player.trophies || 0,
        currentLeagueGroupTag: player.currentLeagueGroupTag || '',
        currentLeagueSeasonId: player.currentLeagueSeasonId || 0,
        source: 'clashking',
        sourceScope,
        summary,
        raw: rawData,
        fetchedAt: new Date(),
        expireAt: now + (5 * 60 * 1000) // 5 mins
      };

      try {
        if (cacheDoc) {
          await db.collection(CACHE_COLLECTION).doc(cacheDoc._id).set({ data: doc });
        } else {
          await db.collection(CACHE_COLLECTION).add({ data: doc });
        }
      } catch (e) {
        console.error('Cache save error', e);
      }
    }
  }

  return {
    playerTag,
    playerName: player.name || playerName,
    type,
    trophies: player.trophies || 0,
    leagueName: player.league?.name || '',
    leagueTierName: player.leagueTier?.name || '',
    currentLeagueSeasonId: player.currentLeagueSeasonId || 0,
    currentLeagueGroupTag: player.currentLeagueGroupTag || '',
    sourceScope,
    stale,
    summary,
    isEmpty: sourceScope === "empty"
  };
}

async function getLeagueRankBattleOverview(event) {
  const { eventId, forceRefresh } = event;
  
  if (!eventId) {
    return { ok: false, message: 'Missing eventId' };
  }

  // 1. Get event players
  let eventPlayers = [];
  try {
    const signupRes = await db.collection('signups').where({ eventId, status: 'approved' }).get();
    eventPlayers = signupRes.data || [];
  } catch (err) {
    return { ok: false, message: 'Failed to fetch event signups' };
  }

  const legendOnePlayers = [];
  const otherRankedPlayers = [];
  let staleCount = 0;
  let emptyCount = 0;
  let legendOneCount = 0;
  let otherRankedCount = 0;

  const BATCH_SIZE = 5;
  for (let i = 0; i < eventPlayers.length; i += BATCH_SIZE) {
    const batch = eventPlayers.slice(i, i + BATCH_SIZE);
    
    await Promise.all(batch.map(async (signup) => {
      const resObj = await processSinglePlayerRankBattle(signup.playerTag, signup.playerName || '未知', eventId, forceRefresh);
      if (!resObj) {
        emptyCount++;
        return;
      }
      
      if (resObj.isEmpty) emptyCount++;
      if (resObj.stale) staleCount++;

      if (resObj.type === "legend_1") {
        legendOneCount++;
        legendOnePlayers.push(resObj);
      } else {
        otherRankedCount++;
        otherRankedPlayers.push(resObj);
      }
    }));
  }


  // Sort players by trophies descending
  legendOnePlayers.sort((a, b) => b.trophies - a.trophies);
  otherRankedPlayers.sort((a, b) => b.trophies - a.trophies);

  return {
    ok: true,
    eventId,
    updatedAt: new Date(),
    summary: {
      totalPlayers: eventPlayers.length,
      legendOneCount,
      otherRankedCount,
      emptyCount,
      staleCount
    },
    legendOnePlayers,
    otherRankedPlayers
  };
}

async function getPlayerRankBattleOverview(event) {
  const { playerTag, forceRefresh } = event;
  
  if (!playerTag) {
    return { ok: false, message: 'Missing playerTag' };
  }

  // Use a special eventId for single player lookups outside of a specific event
  const resObj = await processSinglePlayerRankBattle(playerTag, '未知', 'single_player', forceRefresh);
  
  if (!resObj) {
    return { ok: false, message: 'Failed to fetch player info' };
  }

  return {
    ok: true,
    playerTag,
    updatedAt: new Date(),
    data: resObj
  };
}

exports.main = async (event, context) => {
  const { action } = event;
  if (action === 'getLeagueRankBattleOverview') {
    return await getLeagueRankBattleOverview(event);
  }
  if (action === 'getPlayerRankBattleOverview') {
    return await getPlayerRankBattleOverview(event);
  }
  return { ok: false, message: 'Unknown action' };
};
