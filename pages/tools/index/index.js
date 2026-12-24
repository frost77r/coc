// pages/tools/index/index.js
// 工具页 - 视觉重塑后的全功能工具中心

const { DEFAULT_PLAYER, DEFAULT_CLAN } = require('../../../utils/storageKeys');
const iconService = require('../../../utils/cocIconService');

const ARMY_BOOK_KEY = 'coc_saved_armies_v1';

Page({
  data: {
    defaultPlayer: null,
    defaultPlayerTag: '',
    defaultClanTag: '',
    savedArmyCount: 0,

    featuredTools: [],

    utilityTools: [
      {
        title: '多号待办与催刀',
        desc: '全账号开战与未出刀清单',
        iconPath: '/images/icons/checklist.png',
        tone: 'green',
        url: '/pages/toolbox/todo/index'
      },
      {
        title: 'CWL 报表导出',
        desc: '生成联赛完整 Excel 报表',
        iconPath: '/images/icons/chart.png',
        tone: 'blue',
        url: '/pages/tools/cwl_analysis/index'
      },
      {
        title: '排行榜',
        desc: '部落/玩家/夜世界/都城榜',
        iconPath: '/images/icons/trophy.png',
        tone: 'amber',
        url: '/pages/ranking/index/index'
      },
      {
        title: '部落搜索',
        desc: '按名称与条件筛选部落',
        iconPath: '/images/icons/search.png',
        tone: 'sky',
        url: '/pages/search/index/index'
      },
      {
        title: '玩家对比',
        desc: '双账号英雄/装备/满级对比',
        iconPath: '/images/icons/compare.png',
        tone: 'indigo',
        url: '/pages/compare/index/index'
      },
      {
        title: '金票赛季',
        desc: '当前赛季剩余倒计时',
        iconPath: '/images/icons/ticket.png',
        tone: 'gold',
        url: '/pages/goldpass/index/index'
      },
      {
        title: '标签查询',
        desc: '官方玩家与部落标签一览',
        iconPath: '/images/icons/tag.png',
        tone: 'cyan',
        url: '/pages/labels/index/index'
      }
    ],

    accountTools: [
      {
        title: '绑定管理',
        desc: '账号与部落',
        iconPath: '/images/icons/user.png',
        tone: 'blue',
        url: '/pages/binding/manage/manage'
      },
      {
        title: '游戏成就',
        desc: '成就完成度',
        iconPath: '/images/icons/award.png',
        tone: 'purple',
        url: '/pages/achievement/index/index',
        needPlayerTag: true
      },
      {
        title: '新增绑定',
        desc: '绑定或关注',
        iconPath: '/images/icons/plus.png',
        tone: 'green',
        url: '/pages/binding/add/index'
      }
    ]
  },

  onLoad() {
    if (iconService.onManifestUpdated) {
      this._offManifest = iconService.onManifestUpdated(() => {
        this._buildFeaturedTools();
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this._buildFeaturedTools();
  },

  onUnload() {
    if (this._offManifest) {
      this._offManifest();
      this._offManifest = null;
    }
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar() && this.getTabBar().syncSelectedByRoute) {
      this.getTabBar().syncSelectedByRoute();
    }
    this.loadDefaults();
  },

  _buildFeaturedTools(savedCount) {
    const count = savedCount !== undefined ? savedCount : this.data.savedArmyCount;
    const featuredTools = [
      {
        title: '装备矿石计算',
        desc: '自动读装备算蓝/紫/星矿缺口',
        badge: '矿石规划',
        tone: 'violet',
        iconUrl: iconService.getEquipmentIcon('Spiky Ball'),
        subIconUrl: iconService.getEquipmentIcon('Electro Boots'),
        url: '/pages/toolbox/ore-calc/index'
      },
      {
        title: '闪震 / 火球计算',
        desc: '13-19本核心防御精准配法术',
        badge: '19本血量',
        tone: 'electric',
        iconUrl: iconService.getSpellIcon('Lightning Spell'),
        subIconUrl: iconService.getEquipmentIcon('Fireball'),
        url: '/pages/toolbox/zap-calc/index'
      },
      {
        title: '配兵收藏库',
        desc: '战报一键收藏与直达链接复制',
        badge: count > 0 ? ('已藏 ' + count + ' 套') : '一键导入',
        tone: 'ocean',
        iconUrl: iconService.getHeroIcon('Dragon Duke'),
        subIconUrl: iconService.getSquadIcon('Balloon Squad'),
        url: '/pages/toolbox/army-book/index'
      },
      {
        title: 'CWL 奖章助手',
        desc: '18段位奖章估算与发奖名单',
        badge: '发奖推荐',
        tone: 'amber',
        iconUrl: iconService.getStaticIcon('clan-cwl'),
        subIconUrl: '',
        url: '/pages/toolbox/cwl-medal/index'
      }
    ];
    this.setData({ featuredTools });
  },

  loadDefaults() {
    const player = wx.getStorageSync(DEFAULT_PLAYER) || null;
    const clan = wx.getStorageSync(DEFAULT_CLAN) || {};
    let savedList = [];
    try {
      savedList = wx.getStorageSync(ARMY_BOOK_KEY) || [];
      if (!Array.isArray(savedList)) savedList = [];
    } catch (e) {
      savedList = [];
    }

    const playerTag = (player && (player.playerTag || player.tag)) || '';
    const defaultPlayer = playerTag ? {
      name: player.playerName || player.name || playerTag,
      tag: playerTag,
      townHallLevel: player.townHallLevel || 0,
      clanName: player.clanName || (player.clan && player.clan.name) || '',
      thIconUrl: player.townHallLevel ? iconService.getTownHallIcon(player.townHallLevel) : ''
    } : null;

    this.setData({
      defaultPlayer,
      defaultPlayerTag: playerTag,
      defaultClanTag: clan.clanTag || clan.tag || '',
      savedArmyCount: savedList.length
    });
    this._buildFeaturedTools(savedList.length);
  },

  goManageBindings() {
    wx.navigateTo({ url: '/pages/binding/manage/manage' });
  },

  goAddBinding() {
    wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
  },

  openTool(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || !item.url) {
      wx.showToast({ title: '功能入口无效', icon: 'none' });
      return;
    }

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
