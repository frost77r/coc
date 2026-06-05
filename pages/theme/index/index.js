const themeManager = require('../../../utils/themeManager.js');

Page({
  data: {
    themes: [],
    currentTheme: 'default'
  },

  onLoad() {
    const app = getApp();
    const currentTheme = app.globalData.currentTheme || 'default';
    
    const themesList = Object.keys(themeManager.THEMES).map(key => {
      const t = themeManager.THEMES[key];
      // 解析背景渐变作为预览卡片背景
      let bg = t.variables['--surface'];
      if (key === 'minimal_black') bg = '#27272A';
      return {
        id: key,
        name: t.name,
        color: t.variables['--primary'],
        primary2: t.variables['--primary-2'],
        bg: bg
      };
    });

    this.setData({
      themes: themesList,
      currentTheme
    });
  },

  selectTheme(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.currentTheme === id) return;
    
    this.setData({ currentTheme: id });
    themeManager.setTheme(id);
    
    wx.showToast({
      title: '主题已切换',
      icon: 'success',
      duration: 1500
    });
  }
});
