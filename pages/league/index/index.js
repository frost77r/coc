Page({
  data: {
    groups: [
      {
        title: '绑定管理',
        items: [
          { key: 'bindPlayer', name: '绑定村庄', desc: '绑定玩家账号，查看完整资料', iconText: '村', badge: '', status: '', url: '/pages/village/bind/bind', disabled: false },
          { key: 'bindClan', name: '绑定/关注部落', desc: '管理或关注部落', iconText: '部', badge: '', status: '', url: '/pages/clan/bind/bind', disabled: false }
        ]
      },
      {
        title: '数据工具',
        items: [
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
