// pages/tools/index/index.js
// 工具页 - 冰霜蓝全功能工具中心（核心常用 2×3 精装卡 + 全套官方 3D 游戏图标）

const { DEFAULT_PLAYER, DEFAULT_CLAN } = require('../../../utils/storageKeys');
const iconService = require('../../../utils/cocIconService');
const haptics = require('../../../utils/haptics');

const ARMY_BOOK_KEY = 'coc_saved_armies_v1';

Page({
  data: {
    themeStyle: '',
    defaultPlayer: null,
    defaultPlayerTag: '',
    defaultClanTag: '',
    savedArmyCount: 0,
    isCnMode: false,
    emptyHeroIconUrl: '',

    featuredTools: [],
    metaBannerTool: null,
    utilityTools: [],
    accountTools: []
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

  _makeFeaturedTools(count, isCn) {
    return [
      {
        title: '进度追踪',
        desc: '导入 JSON 算满本',
        badge: '满本',
        tone: 'ocean',
        bgArt: '/images/art/card-json-import.jpg',
        iconUrl: iconService.getTownHallIcon(19),
        subIconUrl: iconService.getIconByType('village', "Builder's Hut"),
        url: '/pages/toolbox/village-progress/index'
      },
      {
        title: '排行榜',
        desc: '全球与地区巅峰榜',
        badge: isCn ? '国际服' : '榜单',
        tone: 'amber',
        globalOnly: true,
        bgArt: '/images/art/card-goldpass.jpg',
        iconUrl: iconService.getStaticIcon('league_i'),
        subIconUrl: iconService.getIconByType('building', 'diamond'),
        url: '/pages/ranking/index/index'
      },
      {
        title: '阵型库',
        desc: '收藏与复制阵型',
        badge: '阵型',
        tone: 'electric',
        bgArt: '/images/art/card-clan-hero.jpg',
        iconUrl: iconService.getBuildingLevelIcon('Revenge Tower', 2),
        subIconUrl: iconService.getBuildingLevelIcon('Monolith', 5),
        url: '/pages/clan/index/index'
      },
      {
        title: '配兵收藏库',
        desc: '收藏与复制配兵',
        badge: count > 0 ? (count + ' 套') : '配兵',
        tone: 'violet',
        bgArt: '/images/art/card-builder-night.jpg',
        iconUrl: iconService.getHeroIcon('Dragon Duke'),
        subIconUrl: iconService.getSquadIcon('Balloon Squad'),
        url: '/pages/toolbox/army-book/index'
      },
      {
        title: '多号待办',
        desc: '开战与升级提醒',
        badge: '待办',
        tone: 'emerald',
        bgArt: '/images/art/card-war-arena.jpg',
        iconUrl: iconService.getIconByType('village', 'Hero Hall'),
        subIconUrl: iconService.getStaticIcon('battle'),
        url: '/pages/toolbox/todo/index'
      },
      {
        title: '名片与战报',
        desc: '生成长图发部落群',
        badge: '长图',
        tone: 'indigo',
        bgArt: '/images/art/card-compare-vs.jpg',
        iconUrl: iconService.getEquipmentIcon('Magic Mirror'),
        subIconUrl: iconService.getStaticIcon('clan-war'),
        url: '/pages/toolbox/share-poster/index'
      }
    ];
  },

  _makeMetaBannerTool() {
    return {
      title: '热门流派榜',
      desc: '传奇杯高胜率流派与代表配兵，一键收藏',
      badge: '热榜',
      iconUrl: iconService.getIconByType('troops', 'Root Rider'),
      subIconUrl: iconService.getEquipmentIcon('Fireball'),
      url: '/pages/toolbox/meta-armies/index'
    };
  },

  _makeUtilityTools(isCn) {
    const list = [
      {
        title: '国服战况监控',
        desc: '云手机实时快照与催刀',
        iconUrl: iconService.getStaticIcon('clan-war'),
        tone: 'emerald',
        url: '/pages/currentwar/index/index?mode=monitor'
      },
      {
        title: '装备矿石计算',
        desc: '蓝 / 紫 / 星矿缺口',
        iconUrl: iconService.getEquipmentIcon('Spiky Ball'),
        tone: 'purple',
        url: '/pages/toolbox/ore-calc/index'
      },
      {
        title: '闪震 / 火球',
        desc: '13-19 本防御配法术',
        iconUrl: iconService.getSpellIcon('Lightning Spell'),
        tone: 'cyan',
        url: '/pages/toolbox/zap-calc/index'
      },
      {
        title: '联赛奖章助手',
        desc: '奖章估算与发奖',
        iconUrl: iconService.getStaticIcon('clan-cwl'),
        tone: 'gold',
        url: '/pages/toolbox/cwl-medal/index'
      },
      {
        title: '玩家对比',
        desc: '双账号属性对比',
        iconUrl: iconService.getHeroIcon('Barbarian King'),
        tone: 'indigo',
        url: '/pages/compare/index/index'
      },
      {
        title: '藏品图鉴',
        desc: '皮肤、场景与装饰收藏',
        iconUrl: iconService.getEquipmentIcon('Magic Mirror'),
        tone: 'gold',
        url: '/pages/toolbox/collections/index'
      },
      {
        title: '升级完工通知',
        desc: '跨号完工提醒与日历',
        iconUrl: iconService.getIconByType('village', 'Helper Hut'),
        tone: 'green',
        url: '/pages/toolbox/upgrade-alerts/index'
      },
      {
        title: '黄金令牌',
        desc: '赛季倒计时',
        iconUrl: '/images/icons/gold-pass.png',
        tone: 'gold',
        url: '/pages/goldpass/index/index'
      },
      {
        title: '联赛战绩表',
        desc: '导出联赛数据表格',
        iconUrl: iconService.getStaticIcon('clan-war'),
        tone: 'sky',
        globalOnly: true,
        url: '/pages/tools/cwl_analysis/index'
      },
      {
        title: '部落搜索',
        desc: '筛选与查找部落',
        iconUrl: iconService.getIconByType('village', 'Clan Castle'),
        tone: 'blue',
        globalOnly: true,
        url: '/pages/search/index/index'
      },
      {
        title: '标签查询',
        desc: '玩家与部落标签',
        iconUrl: iconService.getEquipmentIcon('Eternal Tome'),
        tone: 'green',
        globalOnly: true,
        url: '/pages/labels/index/index'
      }
    ];
    return list.map(it => ({
      ...it,
      showGlobalBadge: !!(isCn && it.globalOnly)
    }));
  },

  _makeAccountTools(isCn) {
    return [
      {
        title: '绑定管理',
        desc: '账号与部落',
        iconUrl: iconService.getHeroIcon('Archer Queen'),
        tone: 'blue',
        url: '/pages/binding/manage/manage'
      },
      {
        title: '游戏成就',
        desc: isCn ? '仅国际服' : '成就完成度',
        iconUrl: iconService.getEquipmentIcon('Heroic Torch'),
        tone: 'purple',
        url: '/pages/achievement/index/index',
        needPlayerTag: true
      },
      {
        title: '新增绑定',
        desc: '国际服 / 国服',
        iconUrl: iconService.getIconByType('village', 'Town Hall'),
        tone: 'green',
        url: '/pages/binding/add/index'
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

    this.setData({
      defaultPlayer,
      defaultPlayerTag: playerTag,
      defaultClanTag: clanTag,
      savedArmyCount: savedList.length,
      isCnMode: isCn,
      emptyHeroIconUrl: iconService.getTownHallIcon(19),
      featuredTools: this._makeFeaturedTools(savedList.length, isCn),
      metaBannerTool: this._makeMetaBannerTool(),
      utilityTools: this._makeUtilityTools(isCn),
      accountTools: this._makeAccountTools(isCn)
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
  },

  onShareAppMessage() {
    return { title: 'COC万能助手 - 全功能工具中心', path: '/pages/tools/index/index' };
  }
});
