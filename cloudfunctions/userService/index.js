// userService 云函数
// 用户资料管理

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const USER_COL = 'coc_users';

// ========== 入口 ==========

exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'getProfile': return await getProfile(openid);
      case 'updateProfile': return await updateProfile(event, openid);
      case 'getLoginState': return await getLoginState(openid);
      case 'health': {
        return { ok: true, service: 'userService' };
      }
      default: return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('userService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
};

// ========== getProfile ==========

async function getProfile(openid) {
  const result = await db.collection(USER_COL).where({ _openid: openid }).get();

  if (result.data && result.data.length > 0) {
    const user = result.data[0];
    return {
      ok: true,
      profile: {
        nickName: user.nickName || '',
        avatarUrl: user.avatarUrl || '',
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }
    };
  }

  // 不存在则创建基础记录
  const now = db.serverDate();
  const record = {
    _openid: openid,
    nickName: '',
    avatarUrl: '',
    createdAt: now,
    updatedAt: now
  };
  await db.collection(USER_COL).add({ data: record });

  return {
    ok: true,
    profile: {
      nickName: '',
      avatarUrl: '',
      createdAt: now,
      updatedAt: now
    }
  };
}

// ========== updateProfile ==========

async function updateProfile(event, openid) {
  let { nickName, avatarUrl } = event;

  // 验证昵称
  if (nickName !== undefined) {
    nickName = String(nickName).trim().substring(0, 20);
  }

  // 验证头像 URL
  if (avatarUrl !== undefined) {
    avatarUrl = String(avatarUrl).trim();
    // 只允许微信临时文件或云存储 URL
    if (avatarUrl && !avatarUrl.startsWith('http') && !avatarUrl.startsWith('cloud://') && !avatarUrl.startsWith('wxfile://')) {
      return { ok: false, message: '头像 URL 格式不正确' };
    }
  }

  const now = db.serverDate();
  const updateData = { updatedAt: now };
  if (nickName !== undefined) updateData.nickName = nickName;
  if (avatarUrl !== undefined) updateData.avatarUrl = avatarUrl;

  const existing = await db.collection(USER_COL).where({ _openid: openid }).get();

  if (existing.data && existing.data.length > 0) {
    await db.collection(USER_COL).doc(existing.data[0]._id).update({ data: updateData });
  } else {
    updateData._openid = openid;
    updateData.nickName = updateData.nickName || '';
    updateData.avatarUrl = updateData.avatarUrl || '';
    updateData.createdAt = now;
    await db.collection(USER_COL).add({ data: updateData });
  }

  return { ok: true };
}

// ========== getLoginState ==========

async function getLoginState(openid) {
  const result = await db.collection(USER_COL).where({ _openid: openid }).get();
  const hasProfile = result.data && result.data.length > 0 && (result.data[0].nickName || result.data[0].avatarUrl);

  // 打码 openid
  let openidMasked = '';
  if (openid && openid.length >= 10) {
    openidMasked = openid.substring(0, 6) + '****' + openid.substring(openid.length - 4);
  } else {
    openidMasked = openid || '';
  }

  return {
    ok: true,
    loggedIn: true,
    openidMasked,
    hasProfile: !!hasProfile
  };
}
