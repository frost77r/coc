const cache = require('./cache');

const WAR_STATUS_TTL = 60 * 1000;

function callCocApi(action, tag) {
  return wx.cloud.callFunction({
    name: 'cocApiService',
    data: { action, tag }
  }).catch(() => null);
}

// 普通部落战：preparation / inWar / warEnded 都算有效
function isActiveCurrentWar(data) {
  if (!data || !data.state) return false;
  return ['preparation', 'inWar', 'warEnded'].indexOf(data.state) !== -1;
}

// CWL 联赛：只有 preparation / inWar 算有效，ended 不算
function isActiveCwlGroup(data) {
  if (!data || !data.state) return false;
  return ['preparation', 'inWar'].indexOf(data.state) !== -1;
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
  const isWar = !!(warResult && warResult.ok && isActiveCurrentWar(warResult.data));
  const isCwl = !!(cwlResult && cwlResult.ok && isActiveCwlGroup(cwlResult.data));

  // 两个接口都失败时，降级使用缓存
  if (!warRes && !cwlRes && cached.hit) {
    return cached.data || 'none';
  }

  const status = isCwl ? 'cwl' : (isWar ? 'war' : 'none');

  // 接口请求成功，写入缓存
  cache.setCache(cacheKey, status, WAR_STATUS_TTL);
  return status;
}

function clearClanWarStatusCache(clanTag) {
  if (!clanTag) return;
  cache.removeCache(cache.makeWarStatusKey(clanTag));
}

module.exports = {
  WAR_STATUS_TTL,
  getClanWarStatus,
  clearClanWarStatusCache
};
