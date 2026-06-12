/**
 * 统一云函数调用封装
 * 返回 Promise，resolve res.result
 */

function callCloud(name, data) {
  return new Promise(function(resolve, reject) {
    wx.cloud.callFunction({
      name: name,
      data: data || {},
      success: function(res) {
        resolve(res.result || {});
      },
      fail: function(err) {
        reject(err);
      }
    });
  });
}

module.exports = {
  callCloud: callCloud
};
