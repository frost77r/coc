// rankService 云函数
const cloud = require('wx-server-sdk');
const { encodeTag, clashRequest } = require('./clashClient');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const PLAYER_INFO_COL = 'playerInfo';
const RANK_LOGS_COL = 'rankLogs';

async function syncRankLogs(event, openid) {
  let { playerTag } = event;
  const forceRefresh = !!(event && event.forceRefresh);
  if (!playerTag) return { ok: false, message: '缺少 playerTag' };
  
  if (!playerTag.startsWith('#')) playerTag = '#' + playerTag;
  
  // 1. 获取官方战报
  const cacheBust = forceRefresh ? `?refresh=${Date.now()}` : '';
  const logRes = await clashRequest(`/players/${encodeTag(playerTag)}/battlelog${cacheBust}`);
  if (!logRes.ok) return logRes;
  
  const items = logRes.data && Array.isArray(logRes.data.items) ? logRes.data.items : [];
  const rankedItems = items.filter(item => item.battleType === 'ranked' || item.battleType === 'homeVillage' || item.battleType === 'legend');
  
  if (rankedItems.length === 0) {
    return { ok: true, data: [] };
  }
  
  // 2. 收集所有 opponentPlayerTag
  const opponentTags = [...new Set(rankedItems.map(item => item.opponentPlayerTag).filter(Boolean))];
  
  // 3. 从数据库 playerInfo 批量查询对手信息
  let cachedPlayers = {};
  if (opponentTags.length > 0) {
    // 微信小程序云开发 where in 限制一次最多查询一定数量，分批查询
    const BATCH_SIZE = 50;
    for (let i = 0; i < opponentTags.length; i += BATCH_SIZE) {
      const batchTags = opponentTags.slice(i, i + BATCH_SIZE);
      try {
        const res = await db.collection(PLAYER_INFO_COL).where({
          playerTag: _.in(batchTags)
        }).get();
        if (res.data) {
          res.data.forEach(p => {
            cachedPlayers[p.playerTag] = p;
          });
        }
      } catch (err) {
        console.error('查询 playerInfo 失败', err);
      }
    }
  }
  
  // 4. 找出缺失的 tag，并发请求官方 API 获取
  const missingTags = opponentTags.filter(tag => !cachedPlayers[tag]);
  
  if (missingTags.length > 0) {
    // 限制并发数量
    const concurrency = 10;
    for (let i = 0; i < missingTags.length; i += concurrency) {
      const batch = missingTags.slice(i, i + concurrency);
      await Promise.all(batch.map(async tag => {
        try {
          const res = await clashRequest(`/players/${encodeTag(tag)}`);
          if (res.ok && res.data) {
            const p = res.data;
            let clanIcon = '';
            if (p.clan && p.clan.badgeUrls) {
              clanIcon = p.clan.badgeUrls.small || p.clan.badgeUrls.medium || '';
            }
            const info = {
              playerTag: p.tag,
              playerName: p.name || '未知玩家',
              clanName: p.clan && p.clan.name ? p.clan.name : '',
              clanBadge: clanIcon,
              updatedAt: db.serverDate()
            };
            
            // 写入或更新数据库
            const existing = await db.collection(PLAYER_INFO_COL).where({ playerTag: p.tag }).get();
            if (existing.data && existing.data.length > 0) {
              await db.collection(PLAYER_INFO_COL).doc(existing.data[0]._id).update({ data: info });
            } else {
              info.createdAt = db.serverDate();
              await db.collection(PLAYER_INFO_COL).add({ data: info });
            }
            
            cachedPlayers[p.tag] = info;
          }
        } catch (err) {
          console.error(`获取缺失玩家 ${tag} 失败`, err);
        }
      }));
    }
  }
  
  // 5. 将战报存储至 rankLogs（并关联 playerInfo）
  const enrichedLogs = [];
  const now = new Date();
  
  for (let i = 0; i < rankedItems.length; i++) {
    const item = rankedItems[i];
    const opponentInfo = cachedPlayers[item.opponentPlayerTag] || {};
    
    // 生成唯一 logId (因为官方 battlelog 没有 id 且没有时间戳，只能拼接属性)
    // 注意：如果是进攻，资源是被掠夺的；如果是防守，资源是损失的。
    const stars = item.stars || 0;
    const dest = item.destructionPercentage || 0;
    const dir = item.attack ? 'atk' : 'def';
    const logId = `${playerTag}_${item.opponentPlayerTag}_${dir}_${stars}_${dest}`;
    
    // 构建关联后的完整数据
    const rankData = { ...item };
    rankData.opponentName = opponentInfo.playerName || '';
    rankData.opponentClanName = opponentInfo.clanName || '';
    rankData.opponentClanIcon = opponentInfo.clanBadge || '';
    
    enrichedLogs.push({
      logId,
      playerTag,
      rankData,
      timestamp: now.getTime() - i * 1000 // 伪造时间戳以保证列表顺序（排在前面的更新）
    });
    
    // 异步更新到数据库
    db.collection(RANK_LOGS_COL).where({ logId }).get().then(async res => {
      if (res.data && res.data.length > 0) {
        // 已存在则更新
        await db.collection(RANK_LOGS_COL).doc(res.data[0]._id).update({
          data: { rankData, updatedAt: db.serverDate() }
        });
      } else {
        // 不存在则新增
        await db.collection(RANK_LOGS_COL).add({
          data: {
            logId,
            playerTag,
            rankData,
            timestamp: now.getTime() - i * 1000, // 用于排序
            createdAt: db.serverDate()
          }
        });
      }
    }).catch(err => console.error(err));
  }
  
  return { ok: true, data: enrichedLogs };
}

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'syncRankLogs': return await syncRankLogs(event, openid);
      default: return { ok: false, message: '未知 action: ' + action };
    }
  } catch (err) {
    console.error(err);
    return { ok: false, message: err.message };
  }
};
