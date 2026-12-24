'use strict';
/**
 * 定时从 ClashKing 官方静态数据同步最新单位/配兵 ID 字典到 server/data/army-id-map.json
 * 建议在服务器 crontab 每周执行一次：
 *   0 4 * * 1 cd /opt/coc-api && node scripts/sync-static-data.js >> /tmp/coc-sync-static.log 2>&1
 */
const fs = require('node:fs');
const path = require('node:path');

const STATIC_URL = process.env.CLASHKING_STATIC_URL || 'https://assets.clashk.ing/static_data.json';
const OUT_FILE = path.resolve(__dirname, '../data/army-id-map.json');

function toIndexMap(items, offset, filterFn) {
  const map = {};
  (items || []).forEach((it) => {
    if (!it || typeof it._id !== 'number' || !it.name) return;
    if (filterFn && !filterFn(it)) return;
    const shortId = it._id - offset;
    if (shortId >= 0) map[String(shortId)] = it.name;
  });
  return map;
}

async function main() {
  console.log('[sync-static-data] fetching', STATIC_URL);
  const res = await fetch(STATIC_URL, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();

  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8')); } catch {}

  const heroes = { ...(prev.heroes || {}), ...toIndexMap(data.heroes, 28000000, h => h.village === 'home' || !h.village) };
  const pets = { ...(prev.pets || {}), ...toIndexMap(data.pets, 73000000) };
  const equipment = { ...(prev.equipment || {}), ...toIndexMap(data.equipment, 90000000) };
  const spells = { ...(prev.spells || {}), ...toIndexMap(data.spells, 26000000) };

  const troops = { ...(prev.troops || {}) };
  const sieges = { ...(prev.sieges || {}) };
  const squads = { ...(prev.squads || {}) };
  (data.troops || []).forEach((t) => {
    if (!t || typeof t._id !== 'number' || !t.name) return;
    if (t.village && t.village !== 'home') return;
    const shortId = t._id - 4000000;
    if (shortId < 0) return;
    const key = String(shortId);
    if (t.is_siege_machine) sieges[key] = t.name;
    else if (/Squad$/i.test(t.name) || shortId >= 195) squads[key] = t.name;
    else troops[key] = t.name;
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const next = {
    version: `${dateTag}-auto`,
    updatedAt: new Date().toISOString(),
    heroes,
    pets,
    equipment,
    troops,
    sieges,
    squads,
    spells
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(next, null, 2));
  console.log('[sync-static-data] updated', OUT_FILE, {
    version: next.version,
    heroes: Object.keys(heroes).length,
    pets: Object.keys(pets).length,
    equipment: Object.keys(equipment).length,
    troops: Object.keys(troops).length,
    sieges: Object.keys(sieges).length,
    squads: Object.keys(squads).length,
    spells: Object.keys(spells).length
  });
}

main().catch((err) => {
  console.error('[sync-static-data] failed:', err && err.message || err);
  process.exit(1);
});
