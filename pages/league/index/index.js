Page({
  data: {
    groups: [
      {
        title: '部落联赛',
        items: [
          { key: 'roster', name: '分配人员', desc: '按联赛种类分配部落成员', iconText: '分', badge: '', status: '', url: '/pages/league/roster/roster', disabled: false },
          { key: 'stats', name: 'CWL战绩', desc: '联赛战绩统计和详情', iconText: '战', badge: '', status: '', url: '/pages/league/stats/stats', disabled: false }
        ]
      },
      {
        title: '数据工具',
        items: [
          { key: 'currentwar', name: '当前部落战', desc: '实时战况和成员进攻统计', iconText: '战', badge: '', status: '', url: '/pages/currentwar/index/index', disabled: false },
          { key: 'warlog', name: '战争日志', desc: '部落历史对战记录', iconText: '史', badge: '', status: '', url: '/pages/warlog/index/index', disabled: false },
          { key: 'compare', name: '玩家对比', desc: '两个玩家数据对比', iconText: '比', badge: '', status: '', url: '/pages/compare/index/index', disabled: false },
          { key: 'capital', name: '都城突袭', desc: '都城突袭周末战绩和成员统计', iconText: '都', badge: '', status: '', url: '/pages/capital/index/index', disabled: false },
          { key: 'builder', name: '建筑大师基地', desc: '查看奖杯、英雄、兵种和成就', iconText: 'BH', badge: '', status: '', url: '/pages/builder/index/index', disabled: false },
          { key: 'ranking', name: '排行榜', desc: '玩家/部落/都城排行榜', iconText: '榜', badge: '', status: '', url: '/pages/ranking/index/index', disabled: false },
          { key: 'labels', name: '标签查询', desc: '部落/玩家标签搜索', iconText: '签', badge: '', status: '', url: '/pages/labels/index/index', disabled: false },
          { key: 'goldpass', name: '金票赛季', desc: '当前赛季信息和倒计时', iconText: '金', badge: '', status: '', url: '/pages/goldpass/index/index', disabled: false },
          { key: 'search', name: '部落搜索', desc: '按名称搜索部落', iconText: '搜', badge: '', status: '', url: '/pages/search/index/index', disabled: false }
        ]
      },
      {
        title: '其他',
        items: [
          { key: 'debug', name: 'API 调试', desc: '调试 COC API 接口', iconText: '调', badge: '', status: '', url: '/pages/debug/index/index', disabled: false },
          { key: 'admin', name: '管理后台', desc: '口令保护的管理功能', iconText: '管', badge: '', status: '', url: '/pages/admin/admin', disabled: false }
        ]
      }
    ]
  },

  onItemTap(e) {
    const { url, disabled } = e.currentTarget.dataset;
    if (disabled) {
      wx.showToast({ title: '即将上线', icon: 'none' });
      return;
    }
    if (url) {
      wx.navigateTo({ url });
    }
  },

  goGroup() {
    wx.navigateTo({ url: '/pages/group/index/index' });
  },

  goHomeworld() {
    wx.navigateTo({ url: '/pages/homeworld/index/index' });
  },

  onShareAppMessage() {
    return {
      title: 'COC万能助手 - 部落冲突工具箱',
      path: '/pages/index/index'
    };
  }
});
