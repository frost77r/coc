// utils/cnAccountStore.js
// 国服（JSON 导入）账号本地持久化仓库（预留云同步抽象边界）

const { CN_ACCOUNTS, CN_JSON_PREFIX, ACTIVE_DEFAULT_ACCOUNT } = require('./storageKeys');
const adapter = require('./villageJsonAdapter');

function normalizeTag(raw) {
  return adapter.normalizeTag(raw);
}

function readIndex() {
  try {
    const list = wx.getStorageSync(CN_ACCOUNTS);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function writeIndex(list) {
  try {
    wx.setStorageSync(CN_ACCOUNTS, Array.isArray(list) ? list : []);
  } catch (e) {}
}

function makeJsonKey(tag) {
  return CN_JSON_PREFIX + normalizeTag(tag).replace(/^#/, '');
}

function getRawJson(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return null;
  try {
    const raw = wx.getStorageSync(makeJsonKey(norm));
    return raw && typeof raw === 'object' ? raw : null;
  } catch (e) {
    return null;
  }
}

function saveRawJson(tag, obj) {
  const norm = normalizeTag(tag);
  if (!norm || !obj) return;
  try {
    wx.setStorageSync(makeJsonKey(norm), obj);
  } catch (e) {}
}

function removeRawJson(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return;
  try {
    wx.removeStorageSync(makeJsonKey(norm));
  } catch (e) {}
}

function getAccountMeta(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return null;
  return readIndex().find((a) => normalizeTag(a.playerTag) === norm) || null;
}

function isCnAccount(tag) {
  return !!getAccountMeta(tag);
}

function listAccounts() {
  return readIndex().map((item) => ({
    ...item,
    region: 'cn',
    regionText: '国服',
    isCn: true,
    bindType: 'cn_json',
    bindTypeText: '国服',
    verified: false,
    syncTimeText: adapter.formatRelativeTime(item.importedAt || item.updatedAt)
  }));
}

function getAdaptedPlayer(tag) {
  const meta = getAccountMeta(tag);
  if (!meta) return null;
  const raw = getRawJson(meta.playerTag);
  if (!raw) return null;
  try {
    return adapter.adaptVillageJsonToPlayer(raw, {
      playerTag: meta.playerTag,
      customName: meta.playerName,
      clanName: meta.clanName,
      importedAt: meta.importedAt,
      overallPct: meta.overallPct
    });
  } catch (e) {
    return null;
  }
}

function upsertFromJson(rawInput, options) {
  const opts = options || {};
  const rawObj = adapter.parseRawVillageJson(rawInput);
  const normTag = normalizeTag(rawObj.tag || opts.playerTag || ('#CN' + String(Date.now()).slice(-6)));
  rawObj.tag = normTag;

  const list = readIndex();
  const existingIdx = list.findIndex((a) => normalizeTag(a.playerTag) === normTag);
  const existing = existingIdx >= 0 ? list[existingIdx] : null;

  const customName = String(opts.customName != null ? opts.customName : (existing ? existing.playerName : '')).trim();
  const clanName = String(opts.clanName != null ? opts.clanName : (existing ? existing.clanName : '')).trim();
  const nowMs = Date.now();

  const player = adapter.adaptVillageJsonToPlayer(rawObj, {
    playerTag: normTag,
    customName,
    clanName,
    importedAt: nowMs
  });

  const record = {
    playerTag: normTag,
    playerName: player.name,
    clanName: clanName || '',
    region: 'cn',
    regionText: '国服',
    isCn: true,
    bindType: 'cn_json',
    bindTypeText: '国服',
    verified: false,
    townHallLevel: player.townHallLevel || 1,
    builderHallLevel: player.builderHallLevel || 0,
    trophies: 0,
    heroTotalLevel: (player.cnMeta && player.cnMeta.heroTotalLevel) || 0,
    equipmentOwned: (player.cnMeta && player.cnMeta.equipmentOwned) || 0,
    activeUpgradeCount: (player.cnMeta && player.cnMeta.activeUpgradeCount) || 0,
    overallPct: (player.cnMeta && player.cnMeta.overallPct) || 0,
    exportTimestamp: (player.cnMeta && player.cnMeta.exportTimestamp) || 0,
    importedAt: nowMs,
    updatedAt: nowMs
  };

  if (existingIdx >= 0) {
    list[existingIdx] = record;
  } else {
    list.unshift(record);
  }

  saveRawJson(normTag, rawObj);
  writeIndex(list);

  if (opts.setAsDefault) {
    setActiveDefaultMeta(normTag, 'cn');
  }

  return {
    account: record,
    player,
    isUpdate: existingIdx >= 0
  };
}

function renameAccount(tag, newName) {
  const norm = normalizeTag(tag);
  const cleanName = String(newName || '').trim().slice(0, 24);
  if (!norm || !cleanName) return null;
  const list = readIndex();
  const idx = list.findIndex((a) => normalizeTag(a.playerTag) === norm);
  if (idx < 0) return null;
  list[idx] = { ...list[idx], playerName: cleanName, updatedAt: Date.now() };
  writeIndex(list);
  return list[idx];
}

function updateProgressPct(tag, overallPct) {
  const norm = normalizeTag(tag);
  const pct = Number(overallPct);
  if (!norm || !Number.isFinite(pct) || pct <= 0) return;
  const list = readIndex();
  const idx = list.findIndex((a) => normalizeTag(a.playerTag) === norm);
  if (idx < 0) return;
  if (list[idx].overallPct === pct) return;
  list[idx] = { ...list[idx], overallPct: pct };
  writeIndex(list);
}

function removeAccount(tag) {
  const norm = normalizeTag(tag);
  if (!norm) return false;
  const list = readIndex();
  const next = list.filter((a) => normalizeTag(a.playerTag) !== norm);
  if (next.length === list.length) return false;
  writeIndex(next);
  removeRawJson(norm);

  const active = getActiveDefaultMeta();
  if (active && normalizeTag(active.playerTag) === norm) {
    clearActiveDefaultMeta();
  }
  return true;
}

function getActiveDefaultMeta() {
  try {
    const v = wx.getStorageSync(ACTIVE_DEFAULT_ACCOUNT);
    return (v && v.playerTag) ? v : null;
  } catch (e) {
    return null;
  }
}

function setActiveDefaultMeta(playerTag, region) {
  const norm = normalizeTag(playerTag);
  if (!norm) return;
  try {
    wx.setStorageSync(ACTIVE_DEFAULT_ACCOUNT, {
      playerTag: norm,
      region: region === 'cn' ? 'cn' : 'global',
      updatedAt: Date.now()
    });
  } catch (e) {}
}

function clearActiveDefaultMeta() {
  try {
    wx.removeStorageSync(ACTIVE_DEFAULT_ACCOUNT);
  } catch (e) {}
}

module.exports = {
  normalizeTag,
  listAccounts,
  getAccountMeta,
  isCnAccount,
  getRawJson,
  getAdaptedPlayer,
  upsertFromJson,
  renameAccount,
  updateProgressPct,
  removeAccount,
  getActiveDefaultMeta,
  setActiveDefaultMeta,
  clearActiveDefaultMeta
};
