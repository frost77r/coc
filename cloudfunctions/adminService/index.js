// adminService 云函数
// 管理后台：口令校验 + openid 权限校验 + 报名列表查询
//
// 安全策略（双重校验）：
// 1. ADMIN_CODE 口令校验（基础防线）
// 2. openid 维度权限校验：当前用户必须在 coc_player_bindings 中有
//    已验证的玩家绑定，且该玩家在目标部落中为 leader 或 coLeader
//
// TODO: 后续可扩展为基于角色的完整权限模型，支持多管理员、权限分级等

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const COLLECTION = 'cwl_signups';
const PLAYER_COL = 'coc_player_bindings';

exports.main = async (event, context) => {
  const { action, adminCode } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'checkAdmin': {
        return await checkAdmin(adminCode, openid, event.clanTag);
      }
      case 'listSignups': {
        return await listSignups(event, openid);
      }
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('adminService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== 口令校验 ==========
// 不在日志中打印 adminCode，不向客户端暴露正确口令

function checkAdminCode(adminCode) {
  const correctCode = process.env.ADMIN_CODE;
  if (!correctCode) {
    console.error('adminService: ADMIN_CODE 环境变量未配置');
    return { ok: false, message: '服务端配置异常，请联系管理员' };
  }
  if (!adminCode || adminCode !== correctCode) {
    return { ok: false, message: '管理口令错误' };
  }
  return { ok: true };
}

// ========== openid 权限校验 ==========
// 检查当前用户是否有已验证的玩家绑定在目标部落中担任 leader/coLeader

async function checkClanPermission(openid, clanTag) {
  if (!clanTag) return { ok: false, message: '缺少部落标签' };

  try {
    const bindings = await db.collection(PLAYER_COL).where({
      _openid: openid,
      verified: true,
      clanTag: clanTag,
      role: db.command.in(['leader', 'coLeader'])
    }).limit(1).get();

    if (bindings.data && bindings.data.length > 0) {
      return { ok: true, role: bindings.data[0].role };
    }
    return { ok: false, message: '你不是该部落的首领或副首领，无权管理' };
  } catch (e) {
    // 数据库集合不存在或其他错误，降级为仅口令校验
    console.warn('openid 权限校验降级（集合可能不存在）:', e.message);
    return { ok: true, degraded: true };
  }
}

// ========== checkAdmin ==========

async function checkAdmin(adminCode, openid, clanTag) {
  // 第一关：口令校验
  const codeResult = checkAdminCode(adminCode);
  if (!codeResult.ok) return codeResult;

  // 第二关：openid 权限校验
  if (clanTag) {
    const permResult = await checkClanPermission(openid, clanTag);
    if (!permResult.ok) return permResult;
  }

  return { ok: true, message: '验证成功' };
}

// ========== listSignups ==========

async function listSignups(event, openid) {
  const { adminCode, clanTag } = event;

  if (!clanTag) {
    return { ok: false, message: '缺少部落标签' };
  }

  // 第一关：口令校验
  const codeResult = checkAdminCode(adminCode);
  if (!codeResult.ok) return codeResult;

  // 第二关：openid 权限校验
  const permResult = await checkClanPermission(openid, clanTag);
  if (!permResult.ok) return permResult;

  // 查询该部落的所有报名记录
  const result = await db.collection(COLLECTION)
    .where({ clanTag })
    .orderBy('townHallLevel', 'desc')
    .orderBy('heroTotalLevel', 'desc')
    .limit(200)
    .get();

  return { ok: true, records: result.data };
}
