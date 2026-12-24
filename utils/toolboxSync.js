'use strict';
// 工具箱本地优先 + 云端静默同步（配兵收藏库 & 阵型库）
// 后端未部署或离线时自动静默降级为纯本地模式，不阻断用户操作。

const { callApi } = require('./api');

const ARMY_BOOK_KEY = 'coc_saved_armies_v1';
const LAYOUTS_KEY = 'my_layouts';

function readLocalArmies() {
  try {
    const list = wx.getStorageSync(ARMY_BOOK_KEY);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function writeLocalArmies(list) {
  try {
    wx.setStorageSync(ARMY_BOOK_KEY, Array.isArray(list) ? list : []);
  } catch (e) {}
}

function readLocalLayouts() {
  try {
    const list = wx.getStorageSync(LAYOUTS_KEY);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function writeLocalLayouts(list) {
  try {
    wx.setStorageSync(LAYOUTS_KEY, Array.isArray(list) ? list : []);
  } catch (e) {}
}

function syncArmies(localList) {
  const current = Array.isArray(localList) ? localList : readLocalArmies();
  return callApi('toolboxService', {
    action: 'syncArmies',
    armies: current
  }).then((res) => {
    const r = res && res.result;
    if (r && r.ok && Array.isArray(r.armies)) {
      writeLocalArmies(r.armies);
      return { synced: true, armies: r.armies };
    }
    return { synced: false, armies: current };
  }).catch(() => ({ synced: false, armies: current }));
}

function pushSaveArmy(army) {
  if (!army || !army.code) return Promise.resolve(false);
  return callApi('toolboxService', {
    action: 'saveArmy',
    army
  }).then((res) => {
    const r = res && res.result;
    if (r && r.ok && Array.isArray(r.armies)) {
      writeLocalArmies(r.armies);
      return true;
    }
    return false;
  }).catch(() => false);
}

function pushDeleteArmy(id, code) {
  if (!id && !code) return Promise.resolve(false);
  return callApi('toolboxService', {
    action: 'deleteArmy',
    id: id || '',
    code: code || ''
  }).then((res) => !!(res && res.result && res.result.ok))
    .catch(() => false);
}

function mergeLocalLayoutImages(cloudList, localList) {
  const localByLink = {};
  const localById = {};
  (localList || []).forEach((item) => {
    if (!item) return;
    if (item.link && item.imageUrl) localByLink[item.link] = item.imageUrl;
    if ((item._id || item.id) && item.imageUrl) localById[item._id || item.id] = item.imageUrl;
  });
  return (cloudList || []).map((item) => {
    const id = item._id || item.id;
    const img = item.imageUrl || localByLink[item.link] || localById[id] || '';
    return {
      ...item,
      _id: id,
      imageUrl: img
    };
  });
}

function syncLayouts(localList) {
  const current = Array.isArray(localList) ? localList : readLocalLayouts();
  return callApi('toolboxService', {
    action: 'syncLayouts',
    layouts: current
  }).then((res) => {
    const r = res && res.result;
    if (r && r.ok && Array.isArray(r.layouts)) {
      const merged = mergeLocalLayoutImages(r.layouts, current);
      writeLocalLayouts(merged);
      return { synced: true, layouts: merged };
    }
    return { synced: false, layouts: current };
  }).catch(() => ({ synced: false, layouts: current }));
}

function pushSaveLayout(layout) {
  if (!layout || !layout.link) return Promise.resolve(false);
  const current = readLocalLayouts();
  return callApi('toolboxService', {
    action: 'saveLayout',
    layout
  }).then((res) => {
    const r = res && res.result;
    if (r && r.ok && Array.isArray(r.layouts)) {
      const merged = mergeLocalLayoutImages(r.layouts, current);
      writeLocalLayouts(merged);
      return true;
    }
    return false;
  }).catch(() => false);
}

function pushDeleteLayout(id, link) {
  if (!id && !link) return Promise.resolve(false);
  return callApi('toolboxService', {
    action: 'deleteLayout',
    id: id || '',
    link: link || ''
  }).then((res) => !!(res && res.result && res.result.ok))
    .catch(() => false);
}

module.exports = {
  ARMY_BOOK_KEY,
  LAYOUTS_KEY,
  readLocalArmies,
  writeLocalArmies,
  readLocalLayouts,
  writeLocalLayouts,
  syncArmies,
  pushSaveArmy,
  pushDeleteArmy,
  syncLayouts,
  pushSaveLayout,
  pushDeleteLayout
};
