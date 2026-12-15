const { callApi } = require('./utils/api');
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
    this.login();
  },

  login(retry = true) {
    wx.login({
      success: ({ code }) => {
        if (!code) {
          if (retry) this.login(false);
          return;
        }
        wx.request({
          url: 'https://api.frost77r.cn/api/auth/login',
          method: 'POST',
          data: { code },
          header: { 'content-type': 'application/json' },
          success: (res) => {
            const body = res.data || {};
            if (res.statusCode === 200 && body.ok && body.token) {
              wx.setStorageSync('authToken', body.token);
              if (body.openid) wx.setStorageSync('openid', body.openid);
            } else if (retry) {
              this.login(false);
            }
          },
          fail: () => {
            if (retry) this.login(false);
          }
        });
      },
      fail: () => {
        if (retry) this.login(false);
      }
    });
  }
});
