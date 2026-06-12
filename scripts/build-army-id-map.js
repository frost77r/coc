const cocData = require('clash-of-clans-data');
const fs = require('fs');
const path = require('path');

function generateMap() {
  const home = cocData.home();

  const troopMap = {};
  home.troops().get().forEach(item => {
    const id = item.dataId - 4000000;
    troopMap[id] = { fullId: item.dataId, name: item.name, iconKey: item.id };
  });
  
  // Inject Super Troops which are missing from clash-of-clans-data
  // Only inject verified non-colliding ones
  const superTroops = {
    26: 'Super Barbarian',
    27: 'Super Archer',
    55: 'Sneaky Goblin',
    29: 'Super Giant',
    28: 'Super Wall Breaker',
    147: 'Super Yeti',
    64: 'Super Valkyrie',
    83: 'Super Wizard',
    63: 'Inferno Dragon',
    84: 'Super Minion',
    66: 'Super Witch',
    76: 'Ice Hound',
    80: 'Super Bowler',
    98: 'Super Hog Rider',
    56: 'Super Miner',
    57: 'Rocket Balloon',
    81: 'Super Dragon'
  };
  Object.keys(superTroops).forEach(id => {
    const name = superTroops[id];
    const fullId = parseInt(id) + 4000000;
    // 只有当该 ID 不存在时才注入，避免覆盖普通兵种 (如 Root Rider 110)
    if (!troopMap[id]) {
      troopMap[id] = { fullId, name: name, iconKey: name.toLowerCase().replace(/ /g, '-') };
    }
  });

  const spellMap = {};
  home.spells().get().forEach(item => {
    const id = item.dataId - 26000000;
    spellMap[id] = { fullId: item.dataId, name: item.name, iconKey: item.id };
  });

  const siegeMap = {};
  home.siegeMachines().get().forEach(item => {
    const id = item.dataId - 4000000;
    siegeMap[id] = { fullId: item.dataId, name: item.name, iconKey: item.id };
  });

  // Inject missing Sieges
  const missingSieges = {
    188: 'Sky Wagon'
  };
  Object.keys(missingSieges).forEach(id => {
    const name = missingSieges[id];
    siegeMap[id] = { fullId: parseInt(id) + 4000000, name: name, iconKey: name.toLowerCase().replace(/ /g, '-') };
  });

  const heroMap = {};
  if (home.heroes) {
    home.heroes().get().forEach(item => {
      const id = item.dataId - 28000000;
      heroMap[id] = { fullId: item.dataId, name: item.name, iconKey: item.id };
    });
  }

  const petMap = {};
  if (home.pets) {
    home.pets().get().forEach(item => {
      const id = item.dataId - 73000000;
      petMap[id] = { fullId: item.dataId, name: item.name, iconKey: item.id };
    });
  }

  const equipMap = {};
  if (home.heroEquipment) {
    home.heroEquipment().get().forEach(item => {
      const id = item.dataId - 90000000;
      equipMap[id] = { fullId: item.dataId, name: item.name, iconKey: item.id };
    });
  }

  // Inject missing Equipment
  const missingEquips = {
    16: 'Monolith Arrow',
    59: 'Electro Fangs'
  };
  Object.keys(missingEquips).forEach(id => {
    const name = missingEquips[id];
    equipMap[id] = { fullId: parseInt(id) + 90000000, name: name, iconKey: name.toLowerCase().replace(/ /g, '-') };
  });

  const out = {
    version: new Date().toISOString().split('T')[0],
    troops: troopMap,
    spells: spellMap,
    sieges: siegeMap,
    heroes: heroMap,
    pets: petMap,
    equipment: equipMap
  };

  // 写入 JS 文件
  const outputPathJs = path.join(__dirname, '..', 'army-id-map.latest.js');
  const fileContentJs = 'module.exports = ' + JSON.stringify(out, null, 2) + ';';
  fs.writeFileSync(outputPathJs, fileContentJs);
  console.log(`Successfully generated ${outputPathJs}`);

  // 写入 JSON 文件
  const outputPathJson = path.join(__dirname, '..', 'army-id-map.latest.json');
  const fileContentJson = JSON.stringify(out, null, 2);
  fs.writeFileSync(outputPathJson, fileContentJson);
  console.log(`Successfully generated ${outputPathJson}`);
}

generateMap();
