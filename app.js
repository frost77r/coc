const CLOUD_ENV = 'coc-d8gwox6bb6b09df4d';

App({
  globalData: {
    needReloadVillage: false,
    needReloadClan: false,
    needReloadWar: false
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用支持云开发的微信基础库');
      return;
    }
    console.log('[CloudBase] 当前初始化环境 =', CLOUD_ENV);
    wx.cloud.init({
      env: CLOUD_ENV,
      traceUser: true
    });
  }
});
