const { callApi } = require('./api');

/**
 * 统一云函数调用封装
 * 返回 Promise，resolve res.result
 */
function callCloud(name, data) {
  return callApi(name, data || {}).then(res => res.result || {});
}

module.exports = {
  callCloud: callCloud
};
