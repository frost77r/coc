// adminService 云函数
// 管理后台：口令校验 + 报名列表查询

const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const COLLECTION = 'cwl_signups';

exports.main = async (event, context) => {
  const { action, adminCode } = event;

  try {
    switch (action) {
      case 'checkAdmin': {
        return checkAdmin(adminCode);
      }
      case 'listSignups': {
        // 每次请求都校验口令
        const authResult = checkAdmin(adminCode);
        if (!authResult.ok) return authResult;
        return await listSignups(event);
      }
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('adminService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

function checkAdmin(adminCode) {
  const correctCode = process.env.ADMIN_CODE;
  if (!correctCode) {
    return { ok: false, message: '后端未配置 ADMIN_CODE 环境变量' };
  }
  if (!adminCode || adminCode !== correctCode) {
    return { ok: false, message: '管理口令错误' };
  }
  return { ok: true, message: '验证成功' };
}

async function listSignups(event) {
  const { clanTag } = event;

  if (!clanTag) {
    return { ok: false, message: '缺少部落标签' };
  }

  // 查询该部落的所有报名记录，按 townHallLevel、heroTotalLevel 降序
  const result = await db.collection(COLLECTION)
    .where({ clanTag })
    .orderBy('townHallLevel', 'desc')
    .orderBy('heroTotalLevel', 'desc')
    .limit(200)
    .get();

  return { ok: true, records: result.data };
}
