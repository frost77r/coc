// signupService 云函数
// 处理 CWL 报名提交和查询

const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const _ = db.command;
const COLLECTION = 'cwl_signups';

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'submitSignup': {
        return await submitSignup(event, openid);
      }
      case 'getMySignups': {
        return await getMySignups(event, openid);
      }
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('signupService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

async function submitSignup(event, openid) {
  const {
    clanTag, playerTag, playerName, townHallLevel,
    heroTotalLevel, heroes, trophies, warPreference,
    status, mode, availableTime, heroUpgrading, note, verified
  } = event;

  if (!clanTag || !playerTag) {
    return { ok: false, message: '缺少必要参数' };
  }

  const now = db.serverDate();

  // 查找是否已存在同一 openid + clanTag + playerTag 的记录
  const existing = await db.collection(COLLECTION).where({
    _openid: openid,
    clanTag: clanTag,
    playerTag: playerTag
  }).get();

  const record = {
    _openid: openid,
    clanTag,
    playerTag,
    playerName: playerName || '',
    townHallLevel: townHallLevel || 0,
    heroTotalLevel: heroTotalLevel || 0,
    heroes: heroes || [],
    trophies: trophies || 0,
    warPreference: warPreference || '',
    status: status || '报名',
    mode: mode || '都可以',
    availableTime: availableTime || '',
    heroUpgrading: heroUpgrading || '否',
    note: note || '',
    verified: verified === true,
    updatedAt: now
  };

  if (existing.data && existing.data.length > 0) {
    // 更新已有记录
    await db.collection(COLLECTION).doc(existing.data[0]._id).update({
      data: record
    });
    return { ok: true, id: existing.data[0]._id, updated: true };
  } else {
    // 新增记录
    record.createdAt = now;
    const result = await db.collection(COLLECTION).add({
      data: record
    });
    return { ok: true, id: result._id, created: true };
  }
}

async function getMySignups(event, openid) {
  const { clanTag } = event;

  const query = { _openid: openid };
  if (clanTag) {
    query.clanTag = clanTag;
  }

  const result = await db.collection(COLLECTION)
    .where(query)
    .orderBy('createdAt', 'desc')
    .get();

  return { ok: true, records: result.data };
}
