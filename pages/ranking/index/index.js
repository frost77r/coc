const { callApi } = require('../../../utils/api');
// pages/ranking/index/index.js
// 排行榜页面 - 支持地区选择、多种排行榜类型切换

const { formatNumber } = require('../../../utils/cocI18n');
const iconService = require('../../../utils/cocIconService');
const { getCache, setCache } = require('../../../utils/cache');
const cocDomain = require('../../../utils/cache/domains/coc');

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
    page: 1,
    hasMore: false,
    rankingsLoading: false,
    showLocationPicker: false,
    pointsLabel: '部落积分'
  },

  onLoad() {
    this._allRankings = [];
    this.loadLocations();
  },

  onShow() {
    if (this.data.locations.length > 0 && !this.data.rankingsLoading && this.data.rankings.length === 0) {
      this.loadRankings();
    }
  },

  // ========== 地区 ==========

  loadLocations() {
    this.setData({ loading: true, error: '' });

    cocDomain.getLocations({ preferCache: true })
      .then((res) => {
        const raw = res && res.data;
        const items = Array.isArray(raw) ? raw : ((raw && raw.items) || []);
        if (!items.length) {
          this.setData({ error: '获取地区列表失败', loading: false });
          return;
        }
        
        // 过滤掉原本可能包含的 global，然后手动在最前面添加
        const filteredItems = items.filter(l => l.id !== 'global' && l.id !== '32000006');
        
        const sorted = filteredItems.sort((a, b) => {
          if (!a.isCountry && b.isCountry) return 1;
          if (a.isCountry && !b.isCountry) return -1;
          return (a.name || '').localeCompare(b.name || '');
        });

        // 插入全球作为第一项
        sorted.unshift({
          id: 'global',
          name: '全球',
          isCountry: false,
          countryCode: 'GLOBAL'
        });

        // 默认选中中国，未找到则选全球，合并为单次 setData
        const china = sorted.find(l => l.countryCode === 'CN');
        this.setData({
          locations: sorted,
          loading: false,
          selectedLocationId: china ? china.id : 'global',
          selectedLocationName: china ? china.name : '全球'
        });

        this.loadRankings();
      }, () => {
        this.setData({ error: '网络请求失败', loading: false });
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
    this._allRankings = [];
    this.setData({ activeTab: key, rankings: [], page: 1, hasMore: false, pointsLabel });
    this.loadRankings();
  },

  loadRankings(force = false) {
    const { selectedLocationId, activeTab } = this.data;
    if (!selectedLocationId) return;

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

    const requestKey = `${action}_${selectedLocationId}`;
    // 防止 onShow、切换筛选和下拉刷新同时为同一榜单发起重复请求。
    this._rankingsRequests = this._rankingsRequests || {};
    // 先标记当前榜单，切换筛选后旧请求不得再写入页面。
    this._rankingsRequestKey = requestKey;
    if (this._rankingsRequests[requestKey]) {
      return this._rankingsRequests[requestKey];
    }

    const cacheKey = `coc_ranking_${requestKey}`;
    if (!force) {
      const cached = getCache(cacheKey);
      if (cached.hit && !cached.expired && cached.data && cached.data.length > 0) {
        const items = cached.data;
        this._allRankings = items;
        this.setData({
          rankings: items.slice(0, 50),
          page: 1,
          hasMore: items.length > 50,
          rankingsLoading: false,
          error: ''
        });
        return Promise.resolve();
      }
    }

    this._rankingsRequestKey = requestKey;
    this.setData({ rankingsLoading: true, error: '' });

    const request = callApi('cocApiService', { action, locationId: selectedLocationId, limit: 200 })
      .then((res) => {
        const result = res.result || {};
        if (!result.ok || !result.data) {
          if (this._rankingsRequestKey === requestKey) {
            this.setData({
              error: result.message || '获取排行榜失败',
              rankingsLoading: false
            });
          }
          return;
        }

        const items = (result.data.items || []).map((item) => {
          const rankChange = item.previousRank && item.rank
            ? item.previousRank - item.rank
            : 0;

          let avatarUrl = '';
          if (item.badgeUrls) {
            avatarUrl = item.badgeUrls.small || item.badgeUrls.medium || item.badgeUrls.large || '';
          } else if (item.leagueTier || item.league) {
            avatarUrl = iconService.getLeagueTierIcon(item);
          } else if (item.builderBaseLeague && item.builderBaseLeague.name) {
            const color = item.builderBaseLeague.name.split(' ')[0].toLowerCase();
            avatarUrl = iconService.getIconByType('building', color);
          }

          return {
            ...item,
            rankChange,
            displayPoints: formatNumber(item[pointsField] || 0),
            avatarUrl
          };
        });

        setCache(cacheKey, items, 15 * 60 * 1000); // 缓存 15 分钟
        // 用户已切换榜单时，旧请求只能写缓存，不能覆盖当前页面。
        if (this._rankingsRequestKey !== requestKey) return;
        this._allRankings = items;
        this.setData({
          rankings: items.slice(0, 50),
          page: 1,
          hasMore: items.length > 50,
          rankingsLoading: false
        });
      }, () => {
        if (this._rankingsRequestKey === requestKey) {
          this.setData({ error: '网络请求失败', rankingsLoading: false });
        }
      }).finally(() => {
        delete this._rankingsRequests[requestKey];
      });

    this._rankingsRequests[requestKey] = request;
    return request;
  },

  onRefresh() {
    if (this.data.rankingsLoading) return;
    this.loadRankings(true);
  },

  onRetry() {
    this.loadLocations();
  },

  onPullDownRefresh() {
    Promise.resolve(this.loadRankings(true)).finally(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    const allRankings = this._allRankings || [];
    const { page, hasMore } = this.data;
    if (!hasMore) return;
    
    wx.showNavigationBarLoading();
    
    const start = page * 50;
    const nextPage = page + 1;
    const slice = allRankings.slice(start, nextPage * 50);
    const patch = {
      page: nextPage,
      hasMore: allRankings.length > nextPage * 50
    };
    slice.forEach((item, idx) => {
      patch[`rankings[${start + idx}]`] = item;
    });
    
    this.setData(patch, () => {
      wx.hideNavigationBarLoading();
    });
  },

  copyTag(e) {
    const tag = e.currentTarget.dataset.tag;
    if (tag) {
      wx.setClipboardData({
        data: tag,
        success: () => wx.showToast({ title: '已复制标签', icon: 'success' })
      });
    }
  },

  onItemTap(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.tag) return;
    
    const tag = encodeURIComponent(item.tag);
    const { activeTab } = this.data;
    
    // 根据当前标签页判断是部落还是玩家
    if (activeTab === 'clan' || activeTab === 'builderClan' || activeTab === 'capital') {
      wx.navigateTo({ url: `/pages/clan/detail/detail?tag=${tag}` });
    } else if (activeTab === 'player' || activeTab === 'builderPlayer') {
      wx.navigateTo({ url: `/pages/player/detail/detail?tag=${tag}` });
    }
  }
});
