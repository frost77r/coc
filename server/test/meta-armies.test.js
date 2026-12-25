'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');

const {
  decodeShareCodeLite,
  classifyArmy,
  aggregateMetaArmies,
  BASELINE_META_ARMIES,
} = require('../src/metaArmyClassifier');

const root = path.resolve(__dirname, '..');
const hasSqlite = (() => {
  try {
    require.resolve('better-sqlite3', { paths: [root] });
    return true;
  } catch {
    return false;
  }
})();

test('metaArmyClassifier decodes, classifies, deduplicates and aggregates top 3 armies', () => {
  const rrCode = 'h0p1e14_8-1p3e39_48-2p16e4_34-4p10e40_12u6x110-8x12-5x7-4x123-2x28-2x58-1x135s3x2-2x5-1x9-1x70-2x120i2x53-1x12d1x2';
  const fbCode = 'h0p1e14_8-1p3e39_48-2p11e22_24-4p10e40_12u3x66-5x7-4x28-2x58-3x5-1x91s2x10-4x35-2x2-1x9-1x53i2x53-1x12d1x2';
  const dragCode = 'h1p3e17_20-2p16e4_24-4p10e40_13-6p4e43_35u11x8-10x5-2x23-1x52s3x16-2x2-2x5-1x9-1x120i10x5d1x2';
  const blimpCode = 'h0p1e14_8-1p3e39_20-2p16e4_34-4p10e40_12u9x8-8x5-1x17-2x23-1x52s2x16-6x35-1x2i4x27-2x4-4x2d1x35';

  assert.equal(classifyArmy(decodeShareCodeLite(rrCode)).id, 'root_rider');
  assert.equal(classifyArmy(decodeShareCodeLite(fbCode)).id, 'fireball');
  assert.equal(classifyArmy(decodeShareCodeLite(dragCode)).id, 'dragons');
  assert.equal(classifyArmy(decodeShareCodeLite(blimpCode)).id, 'super_blimp');

  // Supports full Clash share URL
  const urlDecoded = decodeShareCodeLite(`https://link.clashofclans.com/cn?action=CopyArmy&army=${rrCode}`);
  assert.equal(classifyArmy(urlDecoded).id, 'root_rider');

  // Filters invalid/tiny armies (< 120 housing)
  assert.equal(classifyArmy(decodeShareCodeLite('u2x0-1x1s1x2')), null);

  const battles = [
    { battleKey: 'k1', shareCode: rrCode, stars: 3, destructionPercentage: 100 },
    { battleKey: 'k1', shareCode: rrCode, stars: 3, destructionPercentage: 100 }, // duplicate ignored
    { battleKey: 'k2', shareCode: rrCode, stars: 2, destructionPercentage: 84 },
    { battleKey: 'k3', shareCode: rrCode, stars: 3, destructionPercentage: 100 },
    { battleKey: 'k4', shareCode: fbCode, stars: 3, destructionPercentage: 100 },
    { battleKey: 'k5', shareCode: dragCode, stars: 2, destructionPercentage: 90 },
  ];

  const agg = aggregateMetaArmies(battles);
  assert.equal(agg.totalBattles, 5);
  assert.equal(agg.rankings[0].id, 'root_rider');
  assert.equal(agg.rankings[0].rank, 1);
  assert.equal(agg.rankings[0].usageRate, 60);
  assert.equal(agg.rankings[0].threeStarRate, 66.7);
  assert.equal(agg.rankings[0].topArmies.length, 1);
  assert.equal(agg.rankings[0].topArmies[0].shareCode, rrCode);

  // Baseline sanity check
  assert.ok(Array.isArray(BASELINE_META_ARMIES.rankings) && BASELINE_META_ARMIES.rankings.length >= 5);
  for (const item of BASELINE_META_ARMIES.rankings) {
    assert.ok(item.topArmies && item.topArmies.length >= 1);
    assert.ok(decodeShareCodeLite(item.topArmies[0].shareCode).mainHousing >= 120);
  }
});

test('metaArmyService handler logic & access control (isolated mock db)', async () => {
  const rows = new Map();
  const mockDbModule = {
    getDb: () => ({
      prepare: (sql) => {
        if (sql.startsWith('SELECT')) {
          return { get: (k) => rows.get(k) || null };
        }
        return {
          run: (key, source, sampleDate, playersSampled, battlesAnalyzed, payloadJson, createdAt, updatedAt) => {
            rows.set(key, {
              snapshot_key: key,
              source,
              sample_date: sampleDate,
              players_sampled: playersSampled,
              battles_analyzed: battlesAnalyzed,
              payload_json: payloadJson,
              created_at: createdAt,
              updated_at: updatedAt,
            });
          },
        };
      },
    }),
    now: () => 1798185000000,
    json: (v) => JSON.stringify(v),
    parseJson: (v, fb) => { try { return JSON.parse(v); } catch { return fb; } },
  };
  const mockCache = (() => {
    const store = new Map();
    return {
      get: (k) => store.get(k) || null,
      set: (k, v) => store.set(k, v),
      del: (k) => store.delete(k),
    };
  })();

  const dbPath = require.resolve('../src/db');
  const cachePath = require.resolve('../src/cache');
  const svcPath = require.resolve('../src/handlers/metaArmyService');
  const origDb = require.cache[dbPath];
  const origCache = require.cache[cachePath];
  const origSvc = require.cache[svcPath];

  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: mockDbModule };
  require.cache[cachePath] = { id: cachePath, filename: cachePath, loaded: true, exports: mockCache };
  delete require.cache[svcPath];

  try {
    const { metaArmyService, saveSnapshot } = require('../src/handlers/metaArmyService');

    // Empty DB falls back to baseline
    const r1 = await metaArmyService({ action: 'getHotArmies', data: {} });
    assert.equal(r1.ok, true);
    assert.equal(r1.data.source, 'baseline');
    assert.ok(r1.data.rankings.length >= 5);

    // Save live snapshot -> subsequent getHotArmies returns live data
    saveSnapshot({
      source: 'live',
      sampleDate: '2026-12-25',
      playersSampled: 80,
      totalBattles: 640,
      rankings: [{ rank: 1, id: 'root_rider', name: '根蔓流', usageRate: 35.2, threeStarRate: 66.1, avgDestruction: 92.4, topArmies: [] }],
    });
    const r2 = await metaArmyService({ action: 'getHotArmies', data: {} });
    assert.equal(r2.ok, true);
    assert.equal(r2.data.source, 'live');
    assert.equal(r2.data.totalBattles, 640);
    assert.equal(r2.data.rankings[0].id, 'root_rider');

    // External syncHotArmies rejected with 403
    await assert.rejects(
      () => metaArmyService({ action: 'syncHotArmies', data: {}, openid: 'user-1' }),
      (err) => err && err.status === 403
    );

    // Health reflects live snapshot
    const h = await metaArmyService({ action: 'health', data: {} });
    assert.equal(h.ok, true);
    assert.equal(h.hasLiveSnapshot, true);
    assert.equal(h.totalBattles, 640);
  } finally {
    delete require.cache[svcPath];
    if (origDb) require.cache[dbPath] = origDb; else delete require.cache[dbPath];
    if (origCache) require.cache[cachePath] = origCache; else delete require.cache[cachePath];
    if (origSvc) require.cache[svcPath] = origSvc;
  }
});

test('metaArmyService HTTP endpoints: getHotArmies anonymous OK & syncHotArmies blocked externally', { skip: !hasSqlite }, async (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'coc-meta-test-'));
  const srv = net.createServer();
  srv.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  const port = srv.address().port;
  await new Promise((r) => srv.close(r));

  const base = `http://127.0.0.1:${port}`;
  const app = spawn(process.execPath, ['src/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      SQLITE_PATH: path.join(work, 'meta.sqlite'),
      TOKEN_SECRET: 'test-secret-not-production',
      ALLOW_DEV_LOGIN: '1',
      ENV_FILE: path.join(work, 'no-env'),
    },
    stdio: 'pipe',
  });
  let output = '';
  app.stderr.on('data', (b) => { output += b.toString(); });
  app.stdout.on('data', (b) => { output += b.toString(); });

  t.after(async () => {
    if (app && app.exitCode === null) {
      app.kill('SIGTERM');
      await Promise.race([once(app, 'exit'), delay(2000)]);
    }
    fs.rmSync(work, { recursive: true, force: true });
  });

  for (let i = 0; i < 80; i++) {
    if (app.exitCode !== null) throw new Error(`app exited ${app.exitCode}: ${output}`);
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) break;
    } catch {}
    await delay(50);
  }

  const hRes = await fetch(`${base}/api/metaArmyService`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'health' }),
  });
  assert.equal(hRes.status, 200);
  const hBody = await hRes.json();
  assert.equal(hBody.ok, true);
  assert.equal(hBody.service, 'metaArmyService');

  const gRes = await fetch(`${base}/api/metaArmyService`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'getHotArmies' }),
  });
  assert.equal(gRes.status, 200);
  const gBody = await gRes.json();
  assert.equal(gBody.ok, true);
  assert.equal(gBody.data.source, 'baseline');
  assert.ok(gBody.data.rankings.length >= 5);

  const sAnon = await fetch(`${base}/api/metaArmyService`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'syncHotArmies' }),
  });
  assert.equal(sAnon.status, 401);

  const loginRes = await fetch(`${base}/api/auth/dev-login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ openid: 'test-meta-user' }),
  });
  const loginBody = await loginRes.json();
  const sAuth = await fetch(`${base}/api/metaArmyService`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${loginBody.token}`,
    },
    body: JSON.stringify({ action: 'syncHotArmies' }),
  });
  assert.equal(sAuth.status, 403);
});
