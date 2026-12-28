const BASE_URL = 'https://api.frost77r.cn/api';
let loginPromise = null;
let cachedToken;

function readAuthToken() {
  if (cachedToken !== undefined) return cachedToken;
  try { cachedToken = wx.getStorageSync('authToken') || ''; }
  catch (e) { cachedToken = ''; }
  return cachedToken;
}

function writeAuthToken(token, openid) {
  cachedToken = token || '';
  try {
    if (token) wx.setStorageSync('authToken', token);
    else wx.removeStorageSync('authToken');
    if (openid) wx.setStorageSync('openid', openid);
    else if (!token) wx.removeStorageSync('openid');
  } catch (e) {}
}

function refreshLogin() {
  if (loginPromise) return loginPromise;
  loginPromise = new Promise((resolve, reject) => {
    wx.login({
      success: ({ code }) => {
        if (!code) { reject(new Error('登录已失效，请重新打开小程序')); return; }
        wx.request({
          url: 'https://api.frost77r.cn/api/auth/login', method: 'POST', data: { code },
          enableHttp2: true,
          header: { 'content-type': 'application/json' },
          success(res) {
            const body = res.data || {};
            if (res.statusCode !== 200 || !body.ok || !body.token) { reject(new Error('登录已失效，请重新登录')); return; }
            writeAuthToken(body.token, body.openid);
            resolve(body.token);
          },
          fail: () => reject(new Error('重新登录失败，请检查网络'))
        });
      },
      fail: () => reject(new Error('重新登录失败，请稍后重试'))
    });
  }).finally(() => { loginPromise = null; });
  return loginPromise;
}

function ensureLogin() {
  const token = readAuthToken();
  if (token) return Promise.resolve(token);
  return refreshLogin();
}

/**
 * 调用自有后端接口，沿用原有的 res.result 返回结构。
 * @param {string} name - 后端接口名
 * @param {object} data - 请求体
 * @param {number} [timeout] - 请求超时毫秒数
 * @returns {Promise<{result: object}>}
 */
function callApi(name, data, timeout) {
  function request(token, retried) {
    return new Promise((resolve, reject) => {
      const header = { 'content-type': 'application/json' };
      if (token) header.Authorization = `Bearer ${token}`;
      wx.request({
        url: `${BASE_URL}/${name}`,
        method: 'POST',
        data: data || {},
        header,
        enableHttp2: true,
        ...(timeout ? { timeout } : {}),
        success(res) {
          if (res.statusCode === 401 && !retried && token) {
            writeAuthToken('', '');
            refreshLogin().then(nextToken => request(nextToken, true)).then(resolve, reject);
            return;
          }
          if (res.statusCode === 401 && !retried && !token) {
            refreshLogin().then(nextToken => request(nextToken, true)).then(resolve, reject);
            return;
          }
          if (res.statusCode !== 200 && res.data && res.data.ok === false) {
            resolve({ result: res.data });
            return;
          }
          if (res.statusCode !== 200) {
            const error = new Error(`请求失败（HTTP ${res.statusCode}）`);
            error.statusCode = res.statusCode;
            reject(error);
            return;
          }
          resolve({ result: res.data });
        },
        fail(err) {
          const message = (err && (err.errMsg || err.message)) || '网络请求失败';
          const error = new Error(message);
          error.errMsg = message;
          reject(error);
        }
      });
    });
  }
  const existingToken = readAuthToken();
  if (!existingToken && loginPromise) {
    return loginPromise.then(nextToken => request(nextToken, false), () => request('', false));
  }
  return request(existingToken, false);
}

module.exports = {
  BASE_URL,
  callApi,
  ensureLogin,
  refreshLogin
};
