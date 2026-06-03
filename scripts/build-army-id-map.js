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
  const superTroops = {
    19: 'Super Barbarian',
    20: 'Super Archer',
    21: 'Super Wall Breaker',
    30: 'Ice Hound',
    31: 'Super Bowler',
    57: 'Rocket Balloon',
    64: 'Super Minion',
    72: 'Super Hog Rider',
    74: 'Super Wizard',
    81: 'Super Dragon'
  };
  Object.keys(superTroops).forEach(id => {
    const name = superTroops[id];
    troopMap[id] = { fullId: parseInt(id) + 4000000, name: name, iconKey: name.toLowerCase().replace(/ /g, '-') };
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

  const outputPath = path.join(__dirname, '..', 'army-id-map.latest.js');
  const fileContent = 'module.exports = ' + JSON.stringify(out, null, 2) + ';';
  fs.writeFileSync(outputPath, fileContent);
  console.log(`Successfully generated ${outputPath}`);
}

generateMap();
