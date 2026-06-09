const cache = require('./cache');

const WAR_STATUS_TTL = 60 * 1000;

function callCocApi(action, tag) {
  return wx.cloud.callFunction({
    name: 'cocApiService',
    data: { action, tag }
  }).catch(() => null);
}

function isActiveWarData(data) {
  return !!(data && data.state && data.state !== 'notInWar');
}

async function getClanWarStatus(clanTag, options = {}) {
  if (!clanTag) return 'none';

  const cacheKey = cache.makeWarStatusKey(clanTag);
  const cached = cache.getCache(cacheKey);

  if (!options.forceRefresh && cached.hit && !cached.expired) {
    return cached.data || 'none';
  }

  const [warRes, cwlRes] = await Promise.all([
    callCocApi('getCurrentWar', clanTag),
    callCocApi('getLeagueGroup', clanTag)
  ]);

  const warResult = warRes && warRes.result;
  const cwlResult = cwlRes && cwlRes.result;
  const isWar = !!(warResult && warResult.ok && isActiveWarData(warResult.data));
  const isCwl = !!(cwlResult && cwlResult.ok && isActiveWarData(cwlResult.data));

  if (!warRes && !cwlRes && cached.hit) {
    return cached.data || 'none';
  }

  const status = isCwl ? 'cwl' : (isWar ? 'war' : 'none');
  cache.setCache(cacheKey, status, WAR_STATUS_TTL);
  return status;
}

module.exports = {
  WAR_STATUS_TTL,
  getClanWarStatus
};
