// pages/tools/index/index.js
// 工具页 - 视觉重塑后的全功能工具中心

const { DEFAULT_PLAYER, DEFAULT_CLAN } = require('../../../utils/storageKeys');
const iconService = require('../../../utils/cocIconService');
const haptics = require('../../../utils/haptics');

const ARMY_BOOK_KEY = 'coc_saved_armies_v1';

const BASE_UTILITY_TOOLS = [
  {
    title: '全村进度追踪',
    desc: '导入 JSON 算满本',
    iconPath: '/images/icons/home.png',
    tone: 'blue',
    url: '/pages/toolbox/village-progress/index'
  },
  {
    title: '名片与战报图',
    desc: '生成海报发部落群',
    iconPath: '/images/icons/camera.png',
    tone: 'purple',
    url: '/pages/toolbox/share-poster/index'
  },
  {
    title: '阵型库',
    desc: '收藏与复制阵型',
    iconPath: '/images/icons/shield.png',
    tone: 'cyan',
    url: '/pages/clan/index/index'
  },
  {
    title: '多号待办',
    desc: '开战与催刀清单',
    iconPath: '/images/icons/checklist.png',
    tone: 'green',
    url: '/pages/toolbox/todo/index'
  },
  {
    title: '玩家对比',
    desc: '双账号属性对比',
    iconPath: '/images/icons/compare.png',
    tone: 'indigo',
    url: '/pages/compare/index/index'
  },
  {
    title: '金票赛季',
    desc: '赛季倒计时',
    iconPath: '/images/icons/ticket.png',
    tone: 'gold',
    url: '/pages/goldpass/index/index'
  },
  {
    title: 'CWL 报表',
    desc: '导出联赛 Excel',
    iconPath: '/images/icons/chart.png',
    tone: 'sky',
    globalOnly: true,
    url: '/pages/tools/cwl_analysis/index'
  },
  {
    title: '排行榜',
    desc: '全球与地区榜单',
    iconPath: '/images/icons/trophy.png',
    tone: 'amber',
    globalOnly: true,
    url: '/pages/ranking/index/index'
  },
  {
    title: '部落搜索',
    desc: '筛选与查找部落',
    iconPath: '/images/icons/search.png',
    tone: 'blue',
    globalOnly: true,
    url: '/pages/search/index/index'
  },
  {
    title: '标签查询',
    desc: '玩家与部落标签',
    iconPath: '/images/icons/tag.png',
    tone: 'cyan',
    globalOnly: true,
    url: '/pages/labels/index/index'
  }
];

Page({
  data: {
    themeStyle: '',
    defaultPlayer: null,
    defaultPlayerTag: '',
    defaultClanTag: '',
    savedArmyCount: 0,
    isCnMode: false,

    featuredTools: [],

    utilityTools: BASE_UTILITY_TOOLS,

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
        this._lastDefaultsSig = '';
        this.loadDefaults(true);
      });
    }
    iconService.initIconManifest({ backgroundRefresh: true }).catch(() => {});
    this.loadDefaults(true);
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
    this.loadDefaults(false);
  },

  _makeFeaturedTools(count) {
    return [
      {
        title: '装备矿石计算',
        desc: '蓝 / 紫 / 星矿缺口',
        badge: '矿石',
        tone: 'violet',
        bgArt: '/images/art/card-clan-hero.jpg',
        iconUrl: iconService.getEquipmentIcon('Spiky Ball'),
        subIconUrl: iconService.getEquipmentIcon('Electro Boots'),
        url: '/pages/toolbox/ore-calc/index'
      },
      {
        title: '闪震 / 火球',
        desc: '13-19 本防御配法术',
        badge: '配法术',
        tone: 'electric',
        bgArt: '/images/art/card-war-arena.jpg',
        iconUrl: iconService.getSpellIcon('Lightning Spell'),
        subIconUrl: iconService.getEquipmentIcon('Fireball'),
        url: '/pages/toolbox/zap-calc/index'
      },
      {
        title: '配兵收藏库',
        desc: '收藏与复制配兵',
        badge: count > 0 ? (count + ' 套') : '配兵',
        tone: 'ocean',
        bgArt: '/images/art/card-builder-night.jpg',
        iconUrl: iconService.getHeroIcon('Dragon Duke'),
        subIconUrl: iconService.getSquadIcon('Balloon Squad'),
        url: '/pages/toolbox/army-book/index'
      },
      {
        title: 'CWL 奖章助手',
        desc: '奖章估算与发奖',
        badge: '联赛',
        tone: 'amber',
        bgArt: '/images/art/card-goldpass.jpg',
        iconUrl: iconService.getStaticIcon('clan-cwl'),
        subIconUrl: '',
        url: '/pages/toolbox/cwl-medal/index'
      }
    ];
  },

  loadDefaults(force) {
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
    const clanTag = clan.clanTag || clan.tag || '';
    const playerName = (player && (player.playerName || player.name)) || playerTag;
    const thLv = (player && player.townHallLevel) || 0;
    const isCn = !!(player && (player.isCn || player.region === 'cn'));
    const pClanName = isCn
      ? (player.syncTimeText ? ('国服 JSON · ' + player.syncTimeText) : '国服 JSON 账号')
      : ((player && (player.clanName || (player.clan && player.clan.name))) || '');
    const sig = [playerTag, playerName, thLv, isCn ? 'cn' : 'global', pClanName, clanTag, savedList.length].join('|');

    if (!force && this._lastDefaultsSig === sig && this.data.featuredTools.length > 0) {
      return;
    }
    this._lastDefaultsSig = sig;

    const defaultPlayer = playerTag ? {
      name: playerName,
      tag: playerTag,
      isCn,
      regionText: isCn ? '国服' : '国际服',
      townHallLevel: thLv,
      clanName: pClanName,
      thIconUrl: thLv ? iconService.getTownHallIcon(thLv) : ''
    } : null;

    const utilityTools = BASE_UTILITY_TOOLS.map(it => ({
      ...it,
      showGlobalBadge: !!(isCn && it.globalOnly)
    }));

    this.setData({
      defaultPlayer,
      defaultPlayerTag: playerTag,
      defaultClanTag: clanTag,
      savedArmyCount: savedList.length,
      isCnMode: isCn,
      featuredTools: this._makeFeaturedTools(savedList.length),
      utilityTools
    });
  },

  goManageBindings() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/binding/manage/manage' });
  },

  goAddBinding() {
    haptics.tap();
    wx.navigateTo({ url: '/pages/binding/add/index?type=player' });
  },

  openTool(e) {
    haptics.tap();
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
