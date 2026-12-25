const { callApi } = require('../../../utils/api');
// pages/search/index/index.js
// 部落搜索页面

var cache = require('../../../utils/cache');
var keys = cache.keys;
var policies = cache.policies;

Page({
  data: {
    keyword: '',
    loading: false,
    error: '',
    results: [],
    hasSearched: false,
    // 筛选
    warFrequency: '',
    warFrequencyOptions: [
      { value: '', label: '全部' },
      { value: 'always', label: '随时开战' },
      { value: 'moreThanOncePerWeek', label: '每周多次' },
      { value: 'oncePerWeek', label: '每周一次' },
      { value: 'lessThanOncePerWeek', label: '偶尔开战' },
      { value: 'never', label: '从不开战' }
    ],
    minClanLevel: '',
    minMembers: '',
    showFilter: false
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  toggleFilter() {
    this.setData({ showFilter: !this.data.showFilter });
  },

  setWarFrequency(e) {
    var value = e.currentTarget.dataset.value;
    this.setData({ warFrequency: value });
  },

  setMinLevel(e) {
    var val = parseInt(e.detail.value) || '';
    this.setData({ minClanLevel: val });
  },

  setMinMembers(e) {
    var val = parseInt(e.detail.value) || '';
    this.setData({ minMembers: val });
  },

  resetFilter() {
    this.setData({
      warFrequency: '',
      minClanLevel: '',
      minMembers: ''
    });
  },

  onSearch() {
    var keyword = this.data.keyword;
    if (!keyword.trim()) {
      wx.showToast({ title: '请输入部落名称', icon: 'none' });
      return;
    }
    if (this.data.showFilter) {
      this.setData({ showFilter: false });
    }
    this.doSearch();
  },

  doSearch(options) {
    var opts = options || {};
    var self = this;
    var keyword = this.data.keyword;
    var warFrequency = this.data.warFrequency;
    var minClanLevel = this.data.minClanLevel;
    var minMembers = this.data.minMembers;

    this.setData({ loading: true, error: '', results: [], hasSearched: true });

    var query = {
      name: keyword.trim(),
      limit: 20
    };

    if (warFrequency) query.warFrequency = warFrequency;
    if (minClanLevel) query.minClanLevel = minClanLevel;
    if (minMembers) query.minMembers = minMembers;

    return cache.cachedCall({
      key: keys.searchResult(keyword.trim() + '|' + warFrequency + '|' + minClanLevel + '|' + minMembers),
      ttl: policies.search.result,
      request: function() {
        return new Promise(function(resolve, reject) {
          callApi('cocApiService', Object.assign({ action: 'searchClans' }, query))
            .then(function(res) { resolve(res.result || {}); }, function(err) { reject(err); });
        });
      },
      preferCache: opts.preferCache !== false,
      forceRefresh: !!opts.forceRefresh,
      staleOnError: true,
      transform: function(result) {
        if (result && result.ok) return result;
        return null;
      }
    }).then(function(res) {
      var result = res.data;
      if (!result || !result.data) {
        self.setData({
          error: (result && result.message) || '搜索失败',
          loading: false
        });
        return;
      }

      var items = (result.data.items || []).map(function(item) {
        return Object.assign({}, item, {
          badgeUrl: item.badgeUrls
            ? (item.badgeUrls.small || item.badgeUrls.medium || '')
            : '',
          warFrequencyText: self.translateWarFrequency(item.warFrequency),
          typeText: self.translateType(item.type)
        });
      });

      self.setData({ results: items, loading: false });
    }).catch(function() {
      self.setData({ error: '网络请求失败', loading: false });
    });
  },

  translateWarFrequency(freq) {
    var map = {
      always: '始终开战',
      moreThanOncePerWeek: '一周多次',
      oncePerWeek: '一周一次',
      lessThanOncePerWeek: '一周少于一次',
      never: '不打'
    };
    return map[freq] || freq || '';
  },

  translateType(type) {
    var map = {
      open: '开放',
      inviteOnly: '邀请制',
      closed: '关闭'
    };
    return map[type] || type || '';
  },

  onClear() {
    this.setData({ keyword: '', results: [], hasSearched: false, error: '' });
  },

  onPullDownRefresh() {
    if (this.data.keyword && this.data.keyword.trim()) {
      Promise.resolve(this.doSearch({ forceRefresh: true, preferCache: false }))
        .finally(function() { wx.stopPullDownRefresh(); });
    } else {
      wx.stopPullDownRefresh();
    }
  },

  goClanDetail(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.navigateTo({ url: '/pages/clan/detail/detail?tag=' + encodeURIComponent(tag) });
    }
  },

  copyTag(e) {
    var tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: function() { wx.showToast({ title: '已复制标签', icon: 'success' }); }
      });
    }
  }
});
