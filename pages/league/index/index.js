Page({
  data: {
    // 功能分组
    groups: [
      {
        title: '常用功能',
        items: [
          { key: 'signup', name: '联赛报名', desc: 'CWL 报名与审核', icon: 'CWL', color: 'purple', url: '/pages/league/signup/signup' },
          { key: 'roster', name: '阵容名单', desc: '编排出战阵容', icon: '阵', color: 'blue', url: '/pages/league/roster/roster' },
          { key: 'stats', name: '战绩统计', desc: '查看对战记录', icon: '战', color: 'green', url: '/pages/league/stats/stats' },
          { key: 'events', name: '赛事管理', desc: '创建和管理赛事', icon: '赛', color: 'gold', url: '/pages/league/manage/events' }
        ]
      },
      {
        title: '管理功能',
        items: [
          { key: 'bindClan', name: '部落绑定/关注', desc: '管理或关注部落', icon: '部', color: 'blue', url: '/pages/clan/bind/bind' },
          { key: 'bindPlayer', name: '玩家绑定', desc: '绑定玩家账号', icon: '玩', color: 'purple', url: '/pages/village/bind/bind' },
          { key: 'admin', name: '管理后台', desc: '口令保护的管理功能', icon: '管', color: 'red', url: '/pages/admin/admin' }
        ]
      },
      {
        title: '数据工具',
        items: [
          { key: 'ranking', name: '排行榜', desc: '玩家/部落排名', icon: '榜', color: 'gold', coming: true },
          { key: 'labels', name: '标签查询', desc: '部落/玩家标签', icon: '签', color: 'green', coming: true },
          { key: 'goldpass', name: '金票赛季', desc: '当前赛季信息', icon: '金', color: 'gold', coming: true },
          { key: 'debug', name: 'API 调试', desc: '接口调试工具', icon: 'D', color: 'blue', coming: true }
        ]
      }
    ]
  },

  onItemTap(e) {
    const { url, coming } = e.currentTarget.dataset;
    if (coming) {
      wx.showToast({ title: '即将上线', icon: 'none' });
      return;
    }
    if (url) {
      wx.navigateTo({ url });
    }
  },

  onShareAppMessage() {
    return { title: 'COC万能助手', path: '/pages/index/index' };
  }
});
