const { getIconByType } = require('./cocIconService');
const { translateItemName } = require('./cocI18n');
const { callApi } = require('./api');
const bundledArmyIdMap = require('../army-id-map.latest.js');

const CACHE_DATA_KEY = 'coc_army_id_map_cache_v1';
const CACHE_VER_KEY = 'coc_army_id_map_version_v1';

let activeMap = bundledArmyIdMap;
let activeVersion = 'bundled';
let combinedTroopDict = {};
let spellDict = {};
let initialized = false;
const listeners = [];

function rebuildDicts(source) {
  const m = source && typeof source === 'object' ? source : bundledArmyIdMap;
  activeMap = {
    heroes: { ...(bundledArmyIdMap.heroes || {}), ...(m.heroes || {}) },
    pets: { ...(bundledArmyIdMap.pets || {}), ...(m.pets || {}) },
    equipment: { ...(bundledArmyIdMap.equipment || {}), ...(m.equipment || {}) },
    troops: { ...(bundledArmyIdMap.troops || {}), ...(m.troops || {}) },
    sieges: { ...(bundledArmyIdMap.sieges || {}), ...(m.sieges || {}) },
    squads: { ...(bundledArmyIdMap.squads || {}), ...(m.squads || {}) },
    spells: { ...(bundledArmyIdMap.spells || {}), ...(m.spells || {}) }
  };
  combinedTroopDict = {
    ...activeMap.troops,
    ...activeMap.sieges,
    ...activeMap.squads
  };
  spellDict = activeMap.spells || {};
}

rebuildDicts(bundledArmyIdMap);

function onArmyMapUpdated(fn) {
  if (typeof fn !== 'function') return function noop() {};
  listeners.push(fn);
  return function off() {
    const idx = listeners.indexOf(fn);
    if (idx >= 0) listeners.splice(idx, 1);
  };
}

function notifyUpdated(oldVer, newVer) {
  listeners.slice().forEach(fn => {
    try { fn({ oldVersion: oldVer, newVersion: newVer }); } catch (e) {}
  });
}

function applyRemoteMap(remote) {
  if (!remote || typeof remote !== 'object') return;
  const oldVer = activeVersion;
  const newVer = remote.version || 'remote';
  rebuildDicts(remote);
  activeVersion = newVer;
  initialized = true;
  try {
    wx.setStorageSync(CACHE_DATA_KEY, remote);
    wx.setStorageSync(CACHE_VER_KEY, newVer);
  } catch (e) {}
  if (newVer !== oldVer) {
    notifyUpdated(oldVer, newVer);
  }
}

function initArmyIdMap(options) {
  const opts = options || {};
  const backgroundRefresh = opts.backgroundRefresh !== false;

  if (!initialized) {
    try {
      const cached = wx.getStorageSync(CACHE_DATA_KEY);
      const cachedVer = wx.getStorageSync(CACHE_VER_KEY);
      if (cached && typeof cached === 'object') {
        rebuildDicts(cached);
        activeVersion = cachedVer || cached.version || 'cached';
        initialized = true;
      }
    } catch (e) {}
  }

  if (!backgroundRefresh && initialized) {
    return Promise.resolve(activeMap);
  }

  return callApi('cocApiService', { action: 'getArmyIdMap' })
    .then(res => {
      const r = res && res.result;
      if (r && r.ok && r.data && typeof r.data === 'object') {
        applyRemoteMap(r.data);
      }
      return activeMap;
    })
    .catch(() => activeMap);
}

function getArmyMapVersion() {
  return activeVersion;
}

function makeShortName(name, fallbackLabel) {
  if (!name || /^Unknown\b/i.test(name)) return fallbackLabel || '活动';
  const cn = translateItemName(name);
  return (cn || name).replace(/法术|小队/g, '').slice(0, 2) || fallbackLabel || '兵';
}

function extractSections(code) {
  const sections = {};
  if (!code || typeof code !== 'string') return sections;

  const re = /([hidus])([^hidus]*)/g;
  let match;

  while ((match = re.exec(code)) !== null) {
    const key = match[1];
    const value = match[2] || '';
    if (!sections[key]) sections[key] = [];
    sections[key].push(value);
  }

  return sections;
}

function parseArmySection(sectionString, dict, typeFallback) {
  const result = [];
  if (!sectionString) return result;

  const items = sectionString.split('-');
  items.forEach(item => {
    if (!item) return;
    const [countStr, idStr] = item.split('x');
    if (countStr && idStr) {
      const id = parseInt(idStr, 10);
      const count = parseInt(countStr, 10);

      let name = `Unknown ID ${id}`;
      const entry = dict[id] || dict[idStr];
      if (entry) {
        name = typeof entry === 'string' ? entry : entry.name;
      }

      const iconUrl = getIconByType(typeFallback, name)
        || getIconByType('sieges', name)
        || getIconByType('squads', name)
        || '';

      result.push({
        id,
        count,
        name,
        nameCn: translateItemName(name),
        shortName: makeShortName(name, typeFallback === 'spells' ? '术' : '活'),
        iconUrl
      });
    }
  });
  return result;
}

function parseHeroSection(sectionString) {
  const result = [];
  if (!sectionString) return result;

  const items = sectionString.split('-');
  const re = /^(?<hero>\d+)(?:m(?<mode>\d+))?(?:p(?<pet>\d+))?(?:e(?<equip>[\d_]+))?$/;

  items.forEach(item => {
    if (!item) return;

    const match = item.match(re);
    if (!match || !match.groups) return;

    const { hero, pet, equip } = match.groups;
    const heroId = parseInt(hero, 10);
    if (isNaN(heroId)) return;

    let heroName = `Unknown Hero ${heroId}`;
    const hEntry = activeMap.heroes && (activeMap.heroes[heroId] || activeMap.heroes[hero]);
    if (hEntry) {
      heroName = typeof hEntry === 'string' ? hEntry : hEntry.name;
    }

    const heroObj = {
      id: heroId,
      name: heroName,
      nameCn: translateItemName(heroName),
      shortName: makeShortName(heroName, '王'),
      iconUrl: getIconByType('heroes', heroName),
      equipment: [],
      pet: null
    };

    if (pet) {
      const petId = parseInt(pet, 10);
      let petName = `Unknown Pet ${petId}`;
      const pEntry = activeMap.pets && (activeMap.pets[petId] || activeMap.pets[pet]);
      if (pEntry) {
        petName = typeof pEntry === 'string' ? pEntry : pEntry.name;
      }
      heroObj.pet = {
        id: petId,
        name: petName,
        nameCn: translateItemName(petName),
        shortName: makeShortName(petName, '宠'),
        iconUrl: getIconByType('pets', petName)
      };
    }

    if (equip) {
      const equipIds = equip.split('_');
      equipIds.forEach(eidStr => {
        const eid = parseInt(eidStr, 10);
        if (!isNaN(eid)) {
          let eName = `Unknown Equip ${eid}`;
          const eEntry = activeMap.equipment && (activeMap.equipment[eid] || activeMap.equipment[eidStr]);
          if (eEntry) {
            eName = typeof eEntry === 'string' ? eEntry : eEntry.name;
          }
          heroObj.equipment.push({
            id: eid,
            name: eName,
            nameCn: translateItemName(eName),
            shortName: makeShortName(eName, '装'),
            iconUrl: getIconByType('equipment', eName)
          });
        }
      });
    }

    result.push(heroObj);
  });

  return result;
}

function parseArmyShareCode(code) {
  const result = {
    heroes: [],
    troops: [],
    spells: [],
    clanCastleTroops: [],
    clanCastleSpells: [],
    unknown: []
  };

  if (!code) return result;

  try {
    const sections = extractSections(code);

    if (sections['h']) {
      sections['h'].forEach(sec => {
        result.heroes.push(...parseHeroSection(sec));
      });
    }
    if (sections['u']) {
      sections['u'].forEach(sec => {
        result.troops.push(...parseArmySection(sec, combinedTroopDict, 'troops'));
      });
    }
    if (sections['s']) {
      sections['s'].forEach(sec => {
        result.spells.push(...parseArmySection(sec, spellDict, 'spells'));
      });
    }
    if (sections['i']) {
      sections['i'].forEach(sec => {
        result.clanCastleTroops.push(...parseArmySection(sec, combinedTroopDict, 'troops'));
      });
    }
    if (sections['d']) {
      sections['d'].forEach(sec => {
        result.clanCastleSpells.push(...parseArmySection(sec, spellDict, 'spells'));
      });
    }
  } catch (e) {
    console.error('解析 armyShareCode 失败:', e);
  }

  return result;
}

module.exports = {
  parseArmyShareCode,
  initArmyIdMap,
  onArmyMapUpdated,
  getArmyMapVersion
};
