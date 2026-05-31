/**
 * 统一网络请求封装
 * 特点：统一错误处理、自动重试、超时控制、友好错误提示
 */

const DEFAULT_TIMEOUT = 15000;
const MAX_RETRY = 2;

/**
 * 发起云函数请求（带重试）
 * @param {string} name - 云函数名
 * @param {object} data - 请求数据
 * @param {object} options - 配置项
 */
function callCloud(name, data = {}, options = {}) {
  const { showLoading = false, loadingText = '加载中...', retry = MAX_RETRY } = options;

  return new Promise((resolve, reject) => {
    let attempt = 0;

    function doRequest() {
      attempt++;

      if (showLoading && attempt === 1) {
        wx.showLoading({ title: loadingText, mask: false });
      }

      const timer = setTimeout(() => {
        if (attempt <= retry) {
          doRequest();
        } else {
          if (showLoading) wx.hideLoading();
          wx.showToast({ title: '请求超时，请检查网络', icon: 'none', duration: 2000 });
          reject(new Error('timeout'));
        }
      }, DEFAULT_TIMEOUT);

      wx.cloud.callFunction({
        name,
        data,
        config: { timeout: DEFAULT_TIMEOUT }
      }).then(res => {
        clearTimeout(timer);
        if (showLoading) wx.hideLoading();

        const result = res.result || {};
        if (result.ok === false) {
          // 云函数返回的业务错误
          const msg = result.message || '请求失败';
          wx.showToast({ title: msg, icon: 'none', duration: 2000 });
          reject(new Error(msg));
        } else {
          resolve(result);
        }
      }).catch(err => {
        clearTimeout(timer);
        console.error(`[callCloud] ${name} attempt ${attempt} failed:`, err);

        if (attempt <= retry) {
          // 延迟重试
          setTimeout(doRequest, 1000 * attempt);
        } else {
          if (showLoading) wx.hideLoading();
          const errMsg = err.errMsg || '';
          if (errMsg.includes('timeout') || errMsg.includes('超时')) {
            wx.showToast({ title: '请求超时，请重试', icon: 'none', duration: 2000 });
          } else if (errMsg.includes('network') || errMsg.includes('网络')) {
            wx.showToast({ title: '网络异常', icon: 'none', duration: 2000 });
          } else {
            wx.showToast({ title: '服务暂时不可用', icon: 'none', duration: 2000 });
          }
          reject(err);
        }
      });
    }

    doRequest();
  });
}

/**
 * 安全的云函数请求（不抛异常，返回统一格式）
 * @param {string} name - 云函数名
 * @param {object} data - 请求数据
 */
async function safeCall(name, data = {}) {
  try {
    const res = await callCloud(name, data);
    return { ok: true, data: res };
  } catch (e) {
    return { ok: false, error: e.message || 'unknown' };
  }
}

/**
 * 批量请求（并发，但限制并发数）
 * @param {Array<{name: string, data: object}>} tasks - 任务列表
 * @param {number} concurrency - 最大并发数
 */
async function batchCall(tasks, concurrency = 3) {
  const results = [];
  for (let i = 0; i < tasks.length; i += concurrency) {
    const batch = tasks.slice(i, i + concurrency);
    const promises = batch.map(t => safeCall(t.name, t.data));
    const batchResults = await Promise.all(promises);
    results.push(...batchResults);
  }
  return results;
}

module.exports = {
  callCloud,
  safeCall,
  batchCall
};
