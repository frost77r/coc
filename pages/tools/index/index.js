// pages/tools/index/index.js
// 工具页 - 所有功能入口

const { DEFAULT_PLAYER, DEFAULT_CLAN } = require('../../../utils/storageKeys');

Page({
  data: {
    groups: [
      {
        title: '核心入口',
        desc: '常用功能与主要业务入口',
        items: [
          { title: '部落联赛报名', desc: '查看和进入联赛报名', icon: '联', url: '/pages/league/index/index' }
        ]
      },
      {
        title: '账号资料',
        items: [
          { title: '我的绑定管理', desc: '管理绑定的账号与关注的部落', icon: '绑', url: '/pages/binding/manage/manage' },
          { title: '游戏成就', desc: '主世界与建筑大师基地成就进度', icon: '★', url: '/pages/achievement/index/index', needPlayerTag: true },
          { title: '新增账号或部落', desc: '绑定账号或关注部落', icon: '+', url: '/pages/binding/add/index' }
        ]
      },
      {
        title: '部落与对战',
        items: [
          { title: '当前战争', desc: '查看部落当前战争状态', icon: '战', url: '/pages/currentwar/index/index', needClanTag: true }
        ]
      },
      {
        title: '查询工具',
        items: [
          { title: '排行榜', desc: '玩家、部落、建筑大师、都城排行', icon: '榜', url: '/pages/ranking/index/index' },
          { title: '标签查询', desc: '玩家和部落标签', icon: '签', url: '/pages/labels/index/index' },
          { title: '金票赛季', desc: '当前金票开始和结束时间', icon: '金', url: '/pages/goldpass/index/index' },
          { title: '部落搜索', desc: '搜索部落或玩家标签', icon: '搜', url: '/pages/search/index/index' },
          { title: '对比工具', desc: '账号、部落或数据对比', icon: '比', url: '/pages/compare/index/index' }
        ]
      },
      {
        title: '管理与调试',
        items: [
          { title: '首领后台', desc: '管理工具与高级操作', icon: '管', url: '/pages/admin/admin' }
        ]
      }
    ],
    defaultPlayerTag: '',
    defaultClanTag: ''
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
    this.loadDefaults();
  },

  loadDefaults() {
    const player = wx.getStorageSync(DEFAULT_PLAYER) || {};
    const clan = wx.getStorageSync(DEFAULT_CLAN) || {};
    
    const playerTag = player.playerTag || player.tag || '';
    let clanTag = clan.clanTag || clan.tag || '';
    
    // 如果没有显式设置默认部落，则尝试从默认账号信息中获取部落标签
    if (!clanTag && player.clanTag) {
      clanTag = player.clanTag;
    }

    this.setData({
      defaultPlayerTag: playerTag,
      defaultClanTag: clanTag
    });
  },

  openTool(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.url) return;

    let url = item.url;

    // 需要 playerTag
    if (item.needPlayerTag) {
      const tag = this.data.defaultPlayerTag;
      if (!tag) {
        wx.showModal({
          title: '需要账号',
          content: '请先添加玩家账号。',
          confirmText: '去添加',
          success: (res) => {
            if (res.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
          }
        });
        return;
      }
      const sep = url.includes('?') ? '&' : '?';
      url += sep + 'playerTag=' + encodeURIComponent(tag);
    }

    // 需要 clanTag
    if (item.needClanTag) {
      const tag = this.data.defaultClanTag;
      if (!tag) {
        wx.showModal({
          title: '需要部落',
          content: '请先新增管理部落或关注部落。',
          confirmText: '去新增',
          success: (res) => {
            if (res.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=clan' });
          }
        });
        return;
      }
      const sep = url.includes('?') ? '&' : '?';
      url += sep + 'clanTag=' + encodeURIComponent(tag);
    }

    // 跳转
    if (item.openType === 'tab') {
      wx.switchTab({ url: item.url }); // tabBar 页面用原始 url
    } else {
      wx.navigateTo({ url });
    }
  },

  onShareAppMessage() {
    return { title: 'COC万能助手 - 工具', path: '/pages/tools/index/index' };
  }
});
