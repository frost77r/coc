const BASE_URL = 'https://api.frost77r.cn/api';

/**
 * 调用自有后端接口，沿用原有的 res.result 返回结构。
 * @param {string} name - 后端接口名
 * @param {object} data - 请求体
 * @param {number} [timeout] - 请求超时毫秒数
 * @returns {Promise<{result: object}>}
 */
function callApi(name, data, timeout) {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync('authToken');
    const header = {
      'content-type': 'application/json'
    };
    if (token) header.Authorization = `Bearer ${token}`;

    wx.request({
      url: `${BASE_URL}/${name}`,
      method: 'POST',
      data: data || {},
      header,
      ...(timeout ? { timeout } : {}),
      success(res) {
        if (res.statusCode !== 200) {
          reject(new Error(`请求失败（HTTP ${res.statusCode}）`));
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

module.exports = {
  BASE_URL,
  callApi
};
