// pages/tools/index/index.js
// 工具页 - 所有功能入口

const { DEFAULT_PLAYER, DEFAULT_CLAN } = require('../../../utils/storageKeys');

Page({
  data: {
    groups: [
      {
        title: '账号资料',
        items: [
          { title: '我的绑定管理', desc: '管理绑定的账号与关注的部落', icon: '绑', url: '/pages/binding/manage/manage' },
          { title: '游戏成就', desc: '主世界与建筑大师基地成就进度', icon: '成', url: '/pages/achievement/index/index', needPlayerTag: true },
          { title: '新增账号或部落', desc: '绑定账号或关注部落', icon: '+', url: '/pages/binding/add/index' }
        ]
      },
      {
        title: '查询工具',
        items: [
          { title: '排行榜', desc: '玩家、部落、建筑大师、都城排行', icon: '榜', url: '/pages/ranking/index/index' },
          { title: '标签查询', desc: '玩家和部落标签', icon: '签', url: '/pages/labels/index/index' },
          { title: '金票赛季', desc: '当前金票开始和结束时间', icon: '金', url: '/pages/goldpass/index/index' },
          { title: '部落搜索', desc: '搜索部落', icon: '搜', url: '/pages/search/index/index' },
          { title: '对比工具', desc: '账号、部落或数据对比', icon: '比', url: '/pages/compare/index/index' },
          { title: '部落联赛数据分析', desc: '根据部落标签分析CWL数据', icon: '联', url: '/pages/tools/cwl_analysis/index' }
        ]
      },
    ],
    defaultPlayerTag: '',
    defaultClanTag: ''
  },

  onShow() {
    // 设置 tabBar 选中状态
    if (typeof this.getTabBar === 'function' && this.getTabBar() && this.getTabBar().syncSelectedByRoute) {
      this.getTabBar().syncSelectedByRoute();
    }
    this.loadDefaults();
  },

  loadDefaults() {
    const player = wx.getStorageSync(DEFAULT_PLAYER) || {};
    const clan = wx.getStorageSync(DEFAULT_CLAN) || {};
    this.setData({
      defaultPlayerTag: player.playerTag || player.tag || '',
      defaultClanTag: clan.clanTag || clan.tag || ''
    });
  },

  openTool(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.url) {
      wx.showToast({ title: '功能入口无效', icon: 'none' });
      return;
    }

    // 检查权限前置条件
    if (item.needPlayerTag && !this.data.defaultPlayerTag) {
      wx.showModal({
        title: '需要绑定账号',
        content: '该功能需要您先绑定一个游戏账号。',
        confirmText: '去绑定',
        success: (res) => {
          if (res.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
        }
      });
      return;
    }
    if (item.needClanTag && !this.data.defaultClanTag) {
      wx.showModal({
        title: '需要关注部落',
        content: '该功能需要您先关注至少一个部落。',
        confirmText: '去关注',
        success: (res) => {
          if (res.confirm) wx.navigateTo({ url: '/pages/binding/add/index?type=clan' });
        }
      });
      return;
    }

    wx.navigateTo({
      url: item.url,
      fail: () => {
        wx.showToast({ title: '页面打开失败，请稍后重试', icon: 'none' });
      }
    });
  }
});
