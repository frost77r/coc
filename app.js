const CLOUD_ENV = 'coc-d8gwox6bb6b09df4d';
const themeManager = require('./utils/themeManager.js');

// 全局覆写 Page 函数以注入主题样式
const originalPage = Page;
Page = function(config) {
  const originalOnLoad = config.onLoad;
  const originalOnShow = config.onShow;

  if (!config.data) config.data = {};

  config.onLoad = function(options) {
    const app = getApp();
    if (app && app.globalData && app.globalData.themeStyle) {
      this.setData({ themeStyle: app.globalData.themeStyle });
    }
    if (originalOnLoad) {
      originalOnLoad.call(this, options);
    }
  };

  config.onShow = function() {
    const app = getApp();
    if (app && app.globalData && app.globalData.themeStyle) {
      if (this.data.themeStyle !== app.globalData.themeStyle) {
        this.setData({ themeStyle: app.globalData.themeStyle });
      }
    }
    if (originalOnShow) {
      originalOnShow.call(this);
    }
  };

  originalPage(config);
};

App({
  globalData: {
    needReloadVillage: false,
    needReloadClan: false,
    needReloadWar: false,
    currentTheme: 'default',
    themeStyle: '',
    hasVerifiedBinding: false
  },

  onLaunch() {
    themeManager.initTheme(this);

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
