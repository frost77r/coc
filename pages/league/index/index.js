Page({
  data: {
    groups: [
      {
        title: '常用功能',
        items: [
          { key: 'signup', name: '部落联赛报名', desc: '查看赛事、提交报名、审核状态', iconText: '联赛', badge: '', status: '', url: '/pages/league/signup/signup', disabled: false },
          { key: 'roster', name: '阵容名单', desc: '编排出战阵容', iconText: '阵', badge: '即将上线', status: 'coming', url: '', disabled: true },
          { key: 'stats', name: '战绩统计', desc: '查看对战记录与统计', iconText: '战', badge: '即将上线', status: 'coming', url: '', disabled: true }
        ]
      },
      {
        title: '部落联赛',
        items: [
          { key: 'events', name: '赛事管理', desc: '创建和管理部落联赛赛事', iconText: '赛', badge: '', status: '', url: '/pages/league/manage/events', disabled: false },
          { key: 'eventCreate', name: '创建赛事', desc: '创建新的部落联赛赛事', iconText: '创', badge: '', status: '', url: '/pages/league/manage/create', disabled: false }
        ]
      },
      {
        title: '数据工具',
        items: [
          { key: 'ranking', name: '排行榜', desc: '玩家/部落排名查询', iconText: '榜', badge: '即将上线', status: 'coming', url: '', disabled: true },
          { key: 'labels', name: '标签查询', desc: '部落/玩家标签搜索', iconText: '签', badge: '即将上线', status: 'coming', url: '', disabled: true },
          { key: 'goldpass', name: '金票赛季', desc: '当前赛季信息', iconText: '金', badge: '即将上线', status: 'coming', url: '', disabled: true },
          { key: 'debug', name: 'API 调试', desc: '接口调试工具', iconText: 'D', badge: '即将上线', status: 'coming', url: '', disabled: true }
        ]
      },
      {
        title: '管理工具',
        items: [
          { key: 'bindClan', name: '部落绑定/关注', desc: '管理或关注部落', iconText: '部', badge: '', status: '', url: '/pages/clan/bind/bind', disabled: false },
          { key: 'bindPlayer', name: '绑定村庄', desc: '绑定玩家账号', iconText: '村', badge: '', status: '', url: '/pages/village/bind/bind', disabled: false },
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

  onShareAppMessage() {
    return { title: 'COC万能助手', path: '/pages/index/index' };
  }
});
