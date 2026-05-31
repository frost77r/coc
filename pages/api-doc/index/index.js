// API文档页面
Page({
  data: {
    baseUrl: 'http://162.14.70.158:3001',
    plans: [
      { name: '免费试用', price: 0, quota: '50次/月', highlight: false },
      { name: '基础版', price: 10, quota: '1,000次/月', highlight: true },
      { name: '专业版', price: 30, quota: '5,000次/月', highlight: false },
      { name: '企业版', price: 100, quota: '30,000次/月', highlight: false }
    ],
    endpoints: [
      { method: 'GET', path: '/players/{playerTag}', desc: '查询玩家信息（等级、大本营、英雄、兵种、奖杯等）' },
      { method: 'POST', path: '/players/{playerTag}/verifytoken', desc: '验证玩家 API Token（body: {"token":"xxx"}）' },
      { method: 'GET', path: '/players/{playerTag}/upcomingchests', desc: '查询玩家宝箱循环预测' },
      { method: 'GET', path: '/clans/{clanTag}', desc: '查询部落信息（名称、等级、成员数、战争记录等）' },
      { method: 'GET', path: '/clans/{clanTag}/members', desc: '查询部落成员列表' },
      { method: 'GET', path: '/clans/{clanTag}/currentwar', desc: '查询部落当前战争状态' },
      { method: 'GET', path: '/clans/{clanTag}/warlog', desc: '查询部落战争历史记录' },
      { method: 'GET', path: '/clans/{clanTag}/capitalraidseasons', desc: '查询都城突袭赛季信息' },
      { method: 'GET', path: '/clans/{clanTag}/currentwar/leaguegroup', desc: '查询 CWL 联赛组成员' },
      { method: 'GET', path: '/clanwarleagues/wars/{warTag}', desc: '查询 CWL 战争详情' },
      { method: 'GET', path: '/locations', desc: '查询所有地区列表（全球/国家/地区）' },
      { method: 'GET', path: '/locations/{id}/rankings/clans', desc: '地区部落排行榜' },
      { method: 'GET', path: '/locations/{id}/rankings/players', desc: '地区玩家排行榜' },
      { method: 'GET', path: '/locations/{id}/rankings/clans-builder-base', desc: '地区建筑大师部落排行榜' },
      { method: 'GET', path: '/locations/{id}/rankings/players-builder-base', desc: '地区建筑大师玩家排行榜' },
      { method: 'GET', path: '/leagues', desc: '查询所有联赛信息' },
      { method: 'GET', path: '/leagues/{leagueId}/seasons', desc: '查询联赛赛季列表' },
      { method: 'GET', path: '/leagues/{leagueId}/seasons/{seasonId}', desc: '查询赛季排名' },
      { method: 'GET', path: '/goldpass/seasons/current', desc: '查询当前金票赛季信息' },
      { method: 'GET', path: '/labels/clans', desc: '查询部落标签' },
      { method: 'GET', path: '/labels/players', desc: '查询玩家标签' }
    ]
  },

  onLoad() {
    // 页面加载
  },

  // 复制BaseUrl
  copyUrl() {
    wx.setClipboardData({
      data: this.data.baseUrl,
      success() {
        wx.showToast({ title: '已复制', icon: 'success' });
      }
    });
  }
});
