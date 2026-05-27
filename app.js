App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用支持云开发的微信基础库');
      return;
    }
    wx.cloud.init({
      env: 'tnt-hqga8br84',
      traceUser: true
    });
  }
});
