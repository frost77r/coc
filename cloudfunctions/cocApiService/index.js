// cocApiService 云函数
// 统一代理 Clash of Clans API

const cloud = require('wx-server-sdk');
const https = require('https');
const { encodeTag, buildQuery, buildPath, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const ICON_MANIFEST_URL = 'https://636f-coc-d8gwox6bb6b09df4d-1437340589.tcb.qcloud.la/coc-icons/v1/manifest.json';

const ACTIONS = [
  'getPlayer',
  'verifyToken',
  'getPlayerBattleLog',
  'getPlayerLeagueHistory',
  'getClan', 'getMembers', 'searchClans',
  'getWarLog', 'getCurrentWar', 'getLeagueGroup', 'getLeagueWar',
  'getCapitalRaidSeasons',
  'getLocations', 'getLocation',
  'getClanRankings', 'getPlayerRankings',
  'getBuilderBaseClanRankings', 'getBuilderBasePlayerRankings',
  'getCapitalRankings',
  'getLeagues', 'getLeague', 'getLeagueSeasons', 'getLeagueSeason',
  'getWarLeagues', 'getWarLeague',
  'getCapitalLeagues', 'getCapitalLeague',
  'getBuilderBaseLeagues', 'getBuilderBaseLeague',
  'getClanLabels', 'getPlayerLabels',
  'getGoldPassSeason',
  'getIconManifest',
  'health'
];

exports.main = async (event, context) => {
  const { action } = event || {};

  try {
    switch (action) {

      // ========== 玩家 ==========

      case 'getPlayer': {
        const { tag } = event;
        if (!tag) return { ok: false, message: '缺少玩家标签' };
        return await clashRequest(`/players/${encodeTag(tag)}`);
      }

      case 'getPlayerBattleLog': {
        const { tag, playerTag } = event;
        const targetTag = tag || playerTag;
        if (!targetTag) return { ok: false, message: '缺少玩家标签' };
        return await clashRequest(`/players/${encodeTag(targetTag)}/battlelog`);
      }

      case 'getPlayerLeagueHistory': {
        const { tag, playerTag } = event;
        const targetTag = tag || playerTag;
        if (!targetTag) return { ok: false, message: '缺少玩家标签' };
        return await clashRequest(`/players/${encodeTag(targetTag)}/leaguehistory`);
      }

      case 'verifyToken': {
        const { tag, playerTag, token } = event;
        const targetTag = tag || playerTag;
        if (!targetTag) return { ok: false, message: '缺少玩家标签' };
        if (!token) return { ok: false, message: '缺少 Token' };
        return await clashRequest(`/players/${encodeTag(targetTag)}/verifytoken`, {
          method: 'POST',
          body: { token }
        });
      }

      // ========== 部落 ==========

      case 'getClan': {
        const { tag } = event;
        if (!tag) return { ok: false, message: '缺少部落标签' };
        return await clashRequest(`/clans/${encodeTag(tag)}`);
      }

      case 'getMembers': {
        const { tag, limit, after, before } = event;
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const path = buildPath(`/clans/${encodeTag(tag)}/members`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'searchClans': {
        const { name, warFrequency, locationId, minMembers, maxMembers,
          minClanPoints, minClanLevel, labelIds, limit, after, before } = event;
        const query = {
          name, warFrequency, locationId, minMembers, maxMembers,
          minClanPoints, minClanLevel, labelIds, limit, after, before
        };
        return await clashRequest(buildPath('/clans', query));
      }

      case 'getWarLog': {
        const { tag, limit, after, before } = event;
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const path = buildPath(`/clans/${encodeTag(tag)}/warlog`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'getCurrentWar': {
        const { tag } = event;
        if (!tag) return { ok: false, message: '缺少部落标签' };
        return await clashRequest(`/clans/${encodeTag(tag)}/currentwar`);
      }

      case 'getLeagueGroup': {
        const { tag } = event;
        if (!tag) return { ok: false, message: '缺少部落标签' };
        return await clashRequest(`/clans/${encodeTag(tag)}/currentwar/leaguegroup`);
      }

      case 'getLeagueWar': {
        const { warTag } = event;
        if (!warTag) return { ok: false, message: '缺少 warTag' };
        return await clashRequest(`/clanwarleagues/wars/${encodeTag(warTag)}`);
      }

      case 'getCapitalRaidSeasons': {
        const { tag, limit, after, before } = event;
        if (!tag) return { ok: false, message: '缺少部落标签' };
        const path = buildPath(`/clans/${encodeTag(tag)}/capitalraidseasons`, { limit, after, before });
        return await clashRequest(path);
      }

      // ========== 地点 & 排行 ==========

      case 'getLocations': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/locations', { limit, after, before }));
      }

      case 'getLocation': {
        const { locationId } = event;
        if (!locationId) return { ok: false, message: '缺少 locationId' };
        return await clashRequest(`/locations/${locationId}`);
      }

      case 'getClanRankings': {
        const { locationId, limit, after, before } = event;
        if (!locationId) return { ok: false, message: '缺少 locationId' };
        const path = buildPath(`/locations/${locationId}/rankings/clans`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'getPlayerRankings': {
        const { locationId, limit, after, before } = event;
        if (!locationId) return { ok: false, message: '缺少 locationId' };
        const path = buildPath(`/locations/${locationId}/rankings/players`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'getBuilderBaseClanRankings': {
        const { locationId, limit, after, before } = event;
        if (!locationId) return { ok: false, message: '缺少 locationId' };
        const path = buildPath(`/locations/${locationId}/rankings/clans-builder-base`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'getBuilderBasePlayerRankings': {
        const { locationId, limit, after, before } = event;
        if (!locationId) return { ok: false, message: '缺少 locationId' };
        const path = buildPath(`/locations/${locationId}/rankings/players-builder-base`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'getCapitalRankings': {
        const { locationId, limit, after, before } = event;
        if (!locationId) return { ok: false, message: '缺少 locationId' };
        const path = buildPath(`/locations/${locationId}/rankings/capitals`, { limit, after, before });
        return await clashRequest(path);
      }

      // ========== 联赛 ==========

      case 'getLeagues': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/leagues', { limit, after, before }));
      }

      case 'getLeague': {
        const { leagueId } = event;
        if (!leagueId) return { ok: false, message: '缺少 leagueId' };
        return await clashRequest(`/leagues/${leagueId}`);
      }

      case 'getLeagueSeasons': {
        const { leagueId, limit, after, before } = event;
        if (!leagueId) return { ok: false, message: '缺少 leagueId' };
        const path = buildPath(`/leagues/${leagueId}/seasons`, { limit, after, before });
        return await clashRequest(path);
      }

      case 'getLeagueSeason': {
        const { leagueId, seasonId, limit, after, before } = event;
        if (!leagueId) return { ok: false, message: '缺少 leagueId' };
        if (!seasonId) return { ok: false, message: '缺少 seasonId' };
        const path = buildPath(`/leagues/${leagueId}/seasons/${seasonId}`, { limit, after, before });
        return await clashRequest(path);
      }

      // ========== 战争联赛 ==========

      case 'getWarLeagues': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/warleagues', { limit, after, before }));
      }

      case 'getWarLeague': {
        const { leagueId } = event;
        if (!leagueId) return { ok: false, message: '缺少 leagueId' };
        return await clashRequest(`/warleagues/${leagueId}`);
      }

      // ========== 都城联赛 ==========

      case 'getCapitalLeagues': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/capitalleagues', { limit, after, before }));
      }

      case 'getCapitalLeague': {
        const { leagueId } = event;
        if (!leagueId) return { ok: false, message: '缺少 leagueId' };
        return await clashRequest(`/capitalleagues/${leagueId}`);
      }

      // ========== 建筑大师联赛 ==========

      case 'getBuilderBaseLeagues': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/builderbaseleagues', { limit, after, before }));
      }

      case 'getBuilderBaseLeague': {
        const { leagueId } = event;
        if (!leagueId) return { ok: false, message: '缺少 leagueId' };
        return await clashRequest(`/builderbaseleagues/${leagueId}`);
      }

      // ========== 标签 ==========

      case 'getClanLabels': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/labels/clans', { limit, after, before }));
      }

      case 'getPlayerLabels': {
        const { limit, after, before } = event;
        return await clashRequest(buildPath('/labels/players', { limit, after, before }));
      }

      // ========== 金票 ==========

      case 'getGoldPassSeason': {
        return await clashRequest('/goldpass/seasons/current');
      }

      // ========== 健康检查 ==========

      case 'getIconManifest': {
        return await getIconManifest();
      }

      case 'health': {
        return {
          ok: true,
          service: 'cocApiService',
          proxyEnabled: !!(process.env.COC_PROXY_BASE_URL || '').trim(),
          proxyBaseLength: (process.env.COC_PROXY_BASE_URL || '').trim().length,
          actions: ACTIONS
        };
      }

      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('cocApiService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== 获取图标 manifest ==========

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('JSON 解析失败'));
        }
      });
    }).on('error', reject);
  });
}

async function getIconManifest() {
  try {
    const manifest = await httpGetJson(ICON_MANIFEST_URL);
    return { ok: true, data: manifest };
  } catch (err) {
    console.warn('getIconManifest failed:', err.message);
    return { ok: false, message: err.message || '读取图标配置失败' };
  }
}
