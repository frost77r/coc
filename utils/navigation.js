/**
 * 底部 Tab 导航工具
 * 统一管理 Tab 跳转和常用导航
 */
const { SELECTED_CLAN_TAG } = require('./storageKeys');

// Tab 路径常量
const TAB_VILLAGE = '/pages/index/index';
const TAB_CLAN = '/pages/village/index/index';
const TAB_WAR = '/pages/clan/index/index';
const TAB_MORE = '/pages/league/index/index';
const TAB_ME = '/pages/me/index/index';

/** 跳转到村庄 Tab */
function goVillage() {
  wx.switchTab({ url: TAB_VILLAGE });
}

/** 跳转到部落 Tab */
function goClan() {
  wx.switchTab({ url: TAB_CLAN });
}

/** 跳转到对战 Tab */
function goWar() {
  wx.switchTab({ url: TAB_WAR });
}

/** 跳转到更多 Tab */
function goMore() {
  wx.switchTab({ url: TAB_MORE });
}

/** 跳转到我的 Tab */
function goMe() {
  wx.switchTab({ url: TAB_ME });
}

/**
 * 缓存当前选中的部落标签并跳转
 * @param {string} clanTag - 部落标签
 * @param {string} targetTab - 目标 Tab: 'war' | 'clan' | 'village'
 */
function cacheSelectedClanTag(clanTag, targetTab) {
  if (clanTag) {
    wx.setStorageSync(SELECTED_CLAN_TAG, clanTag);
  }
  switch (targetTab) {
    case 'war':
      goWar();
      break;
    case 'clan':
      goClan();
      break;
    case 'village':
      goVillage();
      break;
    default:
      goWar();
  }
}

module.exports = {
  TAB_VILLAGE,
  TAB_CLAN,
  TAB_WAR,
  TAB_MORE,
  TAB_ME,
  goVillage,
  goClan,
  goWar,
  goMore,
  goMe,
  cacheSelectedClanTag
};
