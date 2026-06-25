const { safeCall } = require('../../../utils/request');
const themeManager = require('../../../utils/themeManager');

Page({
  data: {
    themeStyle: '',
    clanTag: '',
    leagueGroup: null,
    hasSearched: false
  },

  onLoad(options) {
    this.setData({ themeStyle: themeManager.getThemeStyle() });
    if (options && options.tag) {
      this.setData({ clanTag: options.tag });
      this.onSearch();
    }
  },

  onInputTag(e) {
    this.setData({ clanTag: e.detail.value.trim().toUpperCase() });
  },

  async onSearch() {
    if (!this.data.clanTag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    
    wx.showLoading({ title: '查询中...' });
    this.setData({ hasSearched: true, leagueGroup: null });

    const res = await safeCall('cocApiService', {
      action: 'getLeagueGroup',
      tag: this.data.clanTag
    });

    wx.hideLoading();

    if (res.ok && res.data) {
      this.setData({ leagueGroup: res.data });
    } else {
      wx.showToast({ title: res.error || '获取失败或该部落不在联赛中', icon: 'none' });
    }
  },

  onExportReport() {
    var clanTag = this.data.clanTag;
    if (!clanTag) return;

    wx.showModal({
      title: '导出 CWL 报表',
      content: '将生成完整的 Excel 报表（包含进攻和防守明细），需要等待片刻。',
      confirmText: '开始导出',
      confirmColor: '#27AE60',
      success: function(modalRes) {
        if (!modalRes.confirm) return;
        wx.showLoading({ title: '生成报表中...', mask: true });

        wx.cloud.callFunction({
          name: 'cwlReportService',
          data: { action: 'generateCWLReport', clanTag: clanTag },
          success: function(res) {
            wx.hideLoading();
            var result = res.result || {};
            if (!result.ok) {
              wx.showToast({ title: result.message || '导出失败', icon: 'none', duration: 3000 });
              return;
            }
            if (result.cached) {
              wx.showToast({ title: '已从缓存获取', icon: 'success', duration: 1500 });
            }
            if (result.url) {
              wx.downloadFile({
                url: result.url,
                success: function(dlRes) {
                  if (dlRes.statusCode === 200) {
                    wx.openDocument({
                      filePath: dlRes.tempFilePath,
                      showMenu: true
                    });
                  }
                }
              });
            }
          },
          fail: function() {
            wx.hideLoading();
            wx.showToast({ title: '请求失败', icon: 'none' });
          }
        });
      }
    });
  }
});
