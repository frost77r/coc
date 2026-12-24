const { getIconByType } = require('./cocIconService');
const { translateItemName } = require('./cocI18n');

const armyIdMap = require('../army-id-map.latest.js');
const COMBINED_TROOP_DICT = {
  ...(armyIdMap.troops || {}),
  ...(armyIdMap.sieges || {}),
  ...(armyIdMap.squads || {})
};
const SPELL_DICT = armyIdMap.spells || {};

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
    
    const { hero, pet, equip, mode } = match.groups;
    
    const heroId = parseInt(hero, 10);
    if (isNaN(heroId)) return;
    
    let heroName = `Unknown Hero ${heroId}`;
    const hEntry = armyIdMap.heroes && (armyIdMap.heroes[heroId] || armyIdMap.heroes[hero]);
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
      const pEntry = armyIdMap.pets && (armyIdMap.pets[petId] || armyIdMap.pets[pet]);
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
          const eEntry = armyIdMap.equipment && (armyIdMap.equipment[eid] || armyIdMap.equipment[eidStr]);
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
        result.troops.push(...parseArmySection(sec, COMBINED_TROOP_DICT, 'troops'));
      });
    }
    if (sections['s']) {
      sections['s'].forEach(sec => {
        result.spells.push(...parseArmySection(sec, SPELL_DICT, 'spells'));
      });
    }
    if (sections['i']) {
      sections['i'].forEach(sec => {
        result.clanCastleTroops.push(...parseArmySection(sec, COMBINED_TROOP_DICT, 'troops'));
      });
    }
    if (sections['d']) {
      sections['d'].forEach(sec => {
        result.clanCastleSpells.push(...parseArmySection(sec, SPELL_DICT, 'spells'));
      });
    }

  } catch (e) {
    console.error('解析 armyShareCode 失败:', e);
  }

  return result;
}

module.exports = {
  parseArmyShareCode
};
