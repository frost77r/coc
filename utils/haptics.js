/**
 * 轻量触感反馈封装（安全降级，模拟器或不支持设备静默忽略）
 */
function vibrate(type) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: type || 'light', fail: function () {} })
    }
  } catch (e) {}
}

function tap() {
  vibrate('light')
}

function success() {
  vibrate('medium')
}

module.exports = {
  tap,
  success
}
