// pages/ranking/index/index.js
// 排行榜页面 - 支持地区选择、多种排行榜类型切换

const { formatNumber } = require('../../../utils/cocI18n');

const POINTS_LABEL_MAP = {
  clan: '部落积分',
  player: '奖杯',
  builderClan: '建筑积分',
  builderPlayer: '建筑奖杯',
  capital: '都城积分'
};

const POINTS_FIELD_MAP = {
  clan: 'clanPoints',
  player: 'trophies',
  builderClan: 'clanBuilderBasePoints',
  builderPlayer: 'builderBaseTrophies',
  capital: 'clanCapitalPoints'
};

Page({
  data: {
    loading: true,
    error: '',
    locations: [],
    selectedLocationId: 32000038,
    selectedLocationName: 'China',
    activeTab: 'clan',
    tabs: [
      { key: 'clan', label: '部落' },
      { key: 'player', label: '玩家' },
      { key: 'builderClan', label: '建筑部落' },
      { key: 'builderPlayer', label: '建筑玩家' },
      { key: 'capital', label: '都城' }
    ],
    rankings: [],
    rankingsLoading: false,
    showLocationPicker: false,
    pointsLabel: '部落积分'
  },

  onLoad() {
    this.loadLocations();
  },

  onShow() {
    if (this.data.locations.length > 0 && !this.data.rankingsLoading) {
      this.loadRankings();
    }
  },

  // ========== 地区 ==========

  loadLocations() {
    this.setData({ loading: true, error: '' });

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action: 'getLocations', limit: 100 },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          this.setData({ error: result.message || '获取地区列表失败', loading: false });
          return;
        }

        const items = result.data.items || [];
        const sorted = items.sort((a, b) => {
          if (!a.isCountry && b.isCountry) return 1;
          if (a.isCountry && !b.isCountry) return -1;
          return (a.name || '').localeCompare(b.name || '');
        });

        this.setData({ locations: sorted, loading: false });

        const china = sorted.find(l => l.countryCode === 'CN');
        if (china) {
          this.setData({
            selectedLocationId: china.id,
            selectedLocationName: china.name
          });
        }

        this.loadRankings();
      },
      fail: () => {
        this.setData({ error: '网络请求失败', loading: false });
      }
    });
  },

  toggleLocationPicker() {
    this.setData({ showLocationPicker: !this.data.showLocationPicker });
  },

  selectLocation(e) {
    const { id, name } = e.currentTarget.dataset;
    this.setData({
      selectedLocationId: id,
      selectedLocationName: name,
      showLocationPicker: false,
      rankings: []
    });
    this.loadRankings();
  },

  // ========== 排行榜 ==========

  switchTab(e) {
    const { key } = e.currentTarget.dataset;
    const pointsLabel = POINTS_LABEL_MAP[key] || '';
    this.setData({ activeTab: key, rankings: [], pointsLabel });
    this.loadRankings();
  },

  loadRankings() {
    const { selectedLocationId, activeTab } = this.data;
    if (!selectedLocationId) return;

    this.setData({ rankingsLoading: true, error: '' });

    const actionMap = {
      clan: 'getClanRankings',
      player: 'getPlayerRankings',
      builderClan: 'getBuilderBaseClanRankings',
      builderPlayer: 'getBuilderBasePlayerRankings',
      capital: 'getCapitalRankings'
    };

    const action = actionMap[activeTab];
    const pointsField = POINTS_FIELD_MAP[activeTab];
    if (!action) return;

    wx.cloud.callFunction({
      name: 'cocApiService',
      data: { action, locationId: selectedLocationId, limit: 50 },
      success: (res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          this.setData({
            error: result.message || '获取排行榜失败',
            rankingsLoading: false
          });
          return;
        }

        const items = (result.data.items || []).map((item) => {
          const rankChange = item.previousRank && item.rank
            ? item.previousRank - item.rank
            : 0;
          return {
            ...item,
            rankChange,
            displayPoints: formatNumber(item[pointsField] || 0),
            clanBadgeUrl: item.badgeUrls
              ? (item.badgeUrls.small || item.badgeUrls.medium || '')
              : ''
          };
        });

        this.setData({ rankings: items, rankingsLoading: false });
      },
      fail: () => {
        this.setData({ error: '网络请求失败', rankingsLoading: false });
      }
    });
  },

  onRefresh() {
    this.loadRankings();
  },

  onRetry() {
    this.loadLocations();
  },

  onPullDownRefresh() {
    this.loadRankings();
    wx.stopPullDownRefresh();
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  }
});
