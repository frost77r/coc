const { ensureLogin, refreshLogin } = require('./utils/api');
const themeManager = require('./utils/themeManager.js');
const { initArmyIdMap } = require('./utils/cocArmy');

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
    this.login();
    initArmyIdMap({ backgroundRefresh: true }).catch(() => {});
  },

  login(retry = true) {
    ensureLogin().catch(() => {
      if (retry) {
        refreshLogin().catch(() => {});
      }
    });
  }
});
