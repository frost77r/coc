const { callApi, BASE_URL } = require('../../../utils/api');
const { safeCall } = require('../../../utils/request');
const { formatLeagueGroupState } = require('../../../utils/cocI18n');
const bindingDomain = require('../../../utils/cache/domains/binding');
const themeManager = require('../../../utils/themeManager');

const API_ORIGIN = BASE_URL.replace(/\/api\/?$/, '');

function resolveDownloadUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return API_ORIGIN + (url.startsWith('/') ? url : '/' + url);
}

Page({
  data: {
    themeStyle: '',
    clanTag: '',
    boundClans: [],
    leagueGroup: null,
    stateText: '',
    hasSearched: false,
    loading: false,
    exporting: false,
    error: ''
  },

  onLoad(options) {
    this.setData({ themeStyle: themeManager.getThemeStyle() });
    bindingDomain.getClans({ preferCache: true }).then((res) => {
      const list = (res && Array.isArray(res.data)) ? res.data : [];
      if (list.length > 0) {
        this.setData({ boundClans: list });
      }
    }).catch(() => {});
    if (options && options.tag) {
      this.setData({ clanTag: decodeURIComponent(options.tag) });
      this.onSearch();
    }
  },

  onQuickSelectClan(e) {
    const tag = e.currentTarget.dataset.tag;
    if (!tag) return;
    this.setData({ clanTag: tag, error: '' }, () => {
      this.onSearch();
    });
  },

  onInputTag(e) {
    this.setData({ clanTag: e.detail.value.trim().toUpperCase(), error: '' });
  },

  async onSearch() {
    if (this.data.loading) return;
    let tag = (this.data.clanTag || '').trim().toUpperCase();
    if (!tag) {
      wx.showToast({ title: '请输入部落标签', icon: 'none' });
      return;
    }
    if (!tag.startsWith('#')) tag = '#' + tag;

    wx.showLoading({ title: '查询中...' });
    this.setData({ clanTag: tag, loading: true, error: '', hasSearched: true, leagueGroup: null, stateText: '' });

    try {
      const res = await safeCall('cocApiService', {
        action: 'getLeagueGroup',
        tag: tag
      });

      if (res.ok && res.data) {
        this.setData({
          leagueGroup: res.data,
          stateText: formatLeagueGroupState(res.data.state),
          loading: false,
          error: ''
        });
      } else {
        const msg = res.error || '获取失败或该部落不在联赛中';
        this.setData({ loading: false, error: msg });
        wx.showToast({ title: msg, icon: 'none' });
      }
    } catch (e) {
      this.setData({ loading: false, error: '网络请求失败，请重试' });
      wx.showToast({ title: '网络请求失败', icon: 'none' });
    } finally {
      wx.hideLoading();
    }
  },

  goClanDetail(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.navigateTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(tag) });
    }
  },

  onExportReport() {
    const self = this;
    const clanTag = this.data.clanTag;
    if (!clanTag || this.data.exporting) return;

    wx.showModal({
      title: '导出 CWL 报表',
      content: '将生成完整的 Excel 报表（包含进攻和防守明细），需要等待片刻。',
      confirmText: '开始导出',
      confirmColor: '#27AE60',
      success: function(modalRes) {
        if (!modalRes.confirm) return;
        self.setData({ exporting: true });
        wx.showLoading({ title: '生成报表中...', mask: true });

        callApi('cwlReportService', { action: 'generateCWLReport', clanTag: clanTag }, 60000)
          .then(function(res) {
            wx.hideLoading();
            const result = res.result || {};
            if (!result.ok) {
              wx.showToast({ title: result.message || '导出失败', icon: 'none', duration: 3000 });
              self.setData({ exporting: false });
              return;
            }
            if (result.cached) {
              wx.showToast({ title: '已从缓存获取', icon: 'success', duration: 1500 });
            }
            const downloadUrl = resolveDownloadUrl(result.url);
            if (!downloadUrl) {
              wx.showToast({ title: '未获取到报表下载链接', icon: 'none' });
              self.setData({ exporting: false });
              return;
            }
            wx.showLoading({ title: '下载报表中...', mask: true });
            wx.downloadFile({
              url: downloadUrl,
              success: function(dlRes) {
                wx.hideLoading();
                if (dlRes.statusCode === 200 && dlRes.tempFilePath) {
                  wx.openDocument({
                    filePath: dlRes.tempFilePath,
                    fileType: 'xlsx',
                    showMenu: true,
                    fail: function() {
                      wx.showToast({ title: '打开报表失败', icon: 'none' });
                    }
                  });
                } else {
                  wx.showToast({ title: '报表下载失败（HTTP ' + dlRes.statusCode + '）', icon: 'none' });
                }
              },
              fail: function() {
                wx.hideLoading();
                wx.showToast({ title: '下载报表失败，请检查网络', icon: 'none' });
              },
              complete: function() {
                self.setData({ exporting: false });
              }
            });
          }, function() {
            wx.hideLoading();
            self.setData({ exporting: false });
            wx.showToast({ title: '请求失败，请稍后重试', icon: 'none' });
          });
      }
    });
  }
});
