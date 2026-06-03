const { getIconByType } = require('./cocIconService');

const TROOP_ID_TO_NAME = {
  0: 'Barbarian',
  1: 'Archer',
  2: 'Goblin',
  3: 'Giant',
  4: 'Wall Breaker',
  5: 'Balloon',
  6: 'Wizard',
  7: 'Healer',
  8: 'Dragon',
  9: 'P.E.K.K.A',
  10: 'Minion',
  11: 'Hog Rider',
  12: 'Valkyrie',
  13: 'Golem',
  15: 'Witch',
  17: 'Lava Hound',
  22: 'Bowler',
  23: 'Baby Dragon',
  24: 'Miner',
  59: 'Electro Dragon',
  27: 'Yeti',
  28: 'Super Wall Breaker',
  58: 'Ice Golem',
  80: 'Thrower',
  82: 'Yeti',
  97: 'Root Rider',
  110: 'Druid',
  132: 'Thrower',
  135: 'Meteor Golem',
  // 超级兵
  19: 'Super Barbarian',
  20: 'Super Archer',
  21: 'Super Wall Breaker',
  30: 'Ice Hound',
  31: 'Super Bowler',
  64: 'Super Minion',
  72: 'Super Hog Rider',
  73: 'Rocket Balloon',
  74: 'Super Wizard',
  // 攻城机器/特殊单位
  51: 'Wall Wrecker',
  52: 'Battle Blimp',
  53: 'Stone Slammer',
  63: 'Siege Barracks',
  87: 'Log Launcher',
  75: 'Flame Flinger',
  91: 'Battle Drill',
  117: 'Troop Launcher',
  123: 'Furnace',
  147: 'Sky Wagon',
  188: 'Troop Launcher'
};

const HERO_ID_TO_NAME = {
  0: 'Barbarian King',
  1: 'Archer Queen',
  2: 'Grand Warden',
  3: 'Royal Champion',
  4: 'Battle Machine',
  5: 'Battle Copter',
  7: 'Minion Prince',
  8: 'Dragon Duke'
};

const PET_ID_TO_NAME = {
  1: 'L.A.S.S.I',
  2: 'Electro Owl',
  3: 'Mighty Yak',
  4: 'Unicorn',
  5: 'Frosty',
  6: 'Diggy',
  7: 'Poison Lizard',
  8: 'Phoenix',
  9: 'Spirit Fox',
  10: 'Angry Jelly',
  11: 'Sneezy',
  12: 'Greedy Raven'
};

const EQUIP_ID_TO_NAME = {
  1: 'Barbarian Puppet',
  2: 'Rage Vial',
  3: 'Archer Puppet',
  4: 'Eternal Tome',
  5: 'Life Gem',
  6: 'Seeking Shield',
  7: 'Royal Gem',
  8: 'Giant Arrow',
  9: 'Earthquake Boots',
  10: 'Earthquake Boots',
  11: 'Vampstache',
  12: 'Healer Puppet',
  13: 'Healing Tome',
  14: 'Rage Gem',
  15: 'Giant Gauntlet',
  16: 'Frozen Arrow',
  17: 'Invisibility Vial',
  18: 'Haste Vial',
  19: 'Healing Tome',
  20: 'Spiky Ball',
  21: 'Magic Mirror',
  48: 'Frozen Arrow',
  51: 'Giant Gauntlet',
  52: 'Dark Orb',
  59: 'Henchmen Puppet'
};

const SPELL_ID_TO_NAME = {
  0: 'Lightning Spell',
  1: 'Healing Spell',
  2: 'Rage Spell',
  3: 'Jump Spell',
  5: 'Freeze Spell',
  9: 'Poison Spell',
  10: 'Earthquake Spell',
  11: 'Haste Spell',
  16: 'Skeleton Spell',
  17: 'Bat Spell',
  28: 'Clone Spell',
  35: 'Invisibility Spell',
  53: 'Recall Spell',
  64: 'Overgrowth Spell',
  70: 'Ice Block Spell',
  98: 'Revive Spell',
  120: 'Totem Spell'
};

function extractSections(code) {
  const sections = {};
  if (!code || typeof code !== 'string') return sections;

  const re = /([hidusm])([^hidusm]*)/g;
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
      const name = dict[id] || `Unknown ID ${id}`;
      result.push({
        id,
        count,
        name,
        iconUrl: getIconByType(typeFallback, name) || getIconByType('sieges', name)
      });
    }
  });
  return result;
}

function parseHeroSection(sectionString) {
  const result = [];
  if (!sectionString) return result;
  
  const items = sectionString.split('-');
  items.forEach(item => {
    if (!item) return;
    
    const pIndex = item.indexOf('p');
    const eIndex = item.indexOf('e');
    
    let heroIdStr = '';
    let petIdStr = '';
    let equipStr = '';
    
    if (pIndex !== -1 && eIndex !== -1) {
      heroIdStr = item.substring(0, pIndex);
      petIdStr = item.substring(pIndex + 1, eIndex);
      equipStr = item.substring(eIndex + 1);
    } else if (pIndex !== -1) {
      heroIdStr = item.substring(0, pIndex);
      petIdStr = item.substring(pIndex + 1);
    } else if (eIndex !== -1) {
      heroIdStr = item.substring(0, eIndex);
      equipStr = item.substring(eIndex + 1);
    } else {
      heroIdStr = item;
    }
    
    const heroId = parseInt(heroIdStr, 10);
    if (isNaN(heroId)) return;
    
    const heroName = HERO_ID_TO_NAME[heroId] || `Unknown Hero ${heroId}`;
    
    const heroObj = {
      id: heroId,
      name: heroName,
      iconUrl: getIconByType('heroes', heroName),
      equipment: [],
      pet: null
    };
    
    if (petIdStr) {
      const petId = parseInt(petIdStr, 10);
      const petName = PET_ID_TO_NAME[petId] || `Unknown Pet ${petId}`;
      heroObj.pet = {
        id: petId,
        name: petName,
        iconUrl: getIconByType('pets', petName)
      };
    }
    
    if (equipStr) {
      const equipIds = equipStr.split('_');
      equipIds.forEach(eidStr => {
        const eid = parseInt(eidStr, 10);
        if (!isNaN(eid)) {
          const eName = EQUIP_ID_TO_NAME[eid] || `Unknown Equip ${eid}`;
          heroObj.equipment.push({
            id: eid,
            name: eName,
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
        result.troops.push(...parseArmySection(sec, TROOP_ID_TO_NAME, 'troops'));
      });
    }
    if (sections['s']) {
      sections['s'].forEach(sec => {
        result.spells.push(...parseArmySection(sec, SPELL_ID_TO_NAME, 'spells'));
      });
    }
    if (sections['i']) {
      sections['i'].forEach(sec => {
        result.clanCastleTroops.push(...parseArmySection(sec, TROOP_ID_TO_NAME, 'troops'));
      });
    }
    if (sections['d']) {
      sections['d'].forEach(sec => {
        result.clanCastleSpells.push(...parseArmySection(sec, SPELL_ID_TO_NAME, 'spells'));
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
