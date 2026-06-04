/**
 * COC 联赛统计工具
 * 区分新排位(leaguehistory)和旧传奇(legendStatistics)
 */

function normalizeNumber(value) {
  if (typeof value === 'number') return value;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatLeagueNumber(value) {
  const n = normalizeNumber(value);
  if (n === null) return '暂无';
  return n.toLocaleString();
}

function getCurrentLeagueStats(player, leagueHistory) {
  const items = (leagueHistory && leagueHistory.items) || [];
  const currentSeasonId = player && player.currentLeagueSeasonId;

  const currentHistory = items.find(item => {
    return String(item.leagueSeasonId) === String(currentSeasonId);
  });

  const tier = player && player.leagueTier;

  return {
    tierId: tier && tier.id ? tier.id : null,
    tierName: tier && tier.name ? tier.name : '',
    tierIconUrl:
      tier && tier.iconUrls &&
      (tier.iconUrls.small || tier.iconUrls.large || ''),
    currentLeagueTrophies: currentHistory ? normalizeNumber(currentHistory.leagueTrophies) : null,
    currentLeaguePlacement: currentHistory ? normalizeNumber(currentHistory.placement) : null,
    currentLeagueSeasonId: currentSeasonId || null
  };
}

function getBestNewLeagueStats(leagueHistory) {
  const items = ((leagueHistory && leagueHistory.items) || [])
    .filter(item => typeof item.leagueTrophies === 'number');

  if (!items.length) return null;

  return items.reduce((best, item) => {
    if (!best) return item;
    if ((item.leagueTrophies || 0) > (best.leagueTrophies || 0)) return item;
    return best;
  }, null);
}

function getOldTrophyStats(player) {
  const legend = (player && player.legendStatistics) || {};

  return {
    trophies: normalizeNumber(player && player.trophies) ?? 0,
    bestTrophies: normalizeNumber(player && player.bestTrophies) ?? 0,
    bestLegendTrophies: legend.bestSeason ? normalizeNumber(legend.bestSeason.trophies) : null,
    bestLegendRank: legend.bestSeason ? normalizeNumber(legend.bestSeason.rank) : null
  };
}

function buildTopLeagueSummary(player, leagueHistory) {
  const current = getCurrentLeagueStats(player, leagueHistory);
  const bestNew = getBestNewLeagueStats(leagueHistory);
  const old = getOldTrophyStats(player);

  const currentSeasonTrophies = current.currentLeagueTrophies;
  const bestNewTrophies = bestNew && typeof bestNew.leagueTrophies === 'number'
    ? bestNew.leagueTrophies : null;
  const oldBestTrophies = old.bestLegendTrophies || old.bestTrophies || null;

  return {
    tierId: current.tierId || null,
    tierName: current.tierName || '',
    tierIconUrl: current.tierIconUrl || '',
    currentSeasonTrophies,
    currentSeasonText: formatLeagueNumber(currentSeasonTrophies),
    bestNewSeasonTrophies: bestNewTrophies,
    bestNewSeasonText: formatLeagueNumber(bestNewTrophies),
    oldBestTrophies,
    oldBestText: formatLeagueNumber(oldBestTrophies),
    currentSeasonId: current.currentLeagueSeasonId,
    bestNewLeagueTierId: bestNew ? bestNew.leagueTierId : null,
    bestNewPlacement: bestNew ? bestNew.placement : null,
    oldBestRank: old.bestLegendRank
  };
}

module.exports = {
  normalizeNumber,
  formatLeagueNumber,
  getCurrentLeagueStats,
  getBestNewLeagueStats,
  getOldTrophyStats,
  buildTopLeagueSummary
};
