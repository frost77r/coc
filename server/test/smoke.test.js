'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
let work, app, base, clash, appOutput = '', locationRequests = 0;
async function freePort() {
  const srv = net.createServer(); srv.listen(0, '127.0.0.1'); await once(srv, 'listening');
  const port = srv.address().port; await new Promise(r => srv.close(r)); return port;
}
async function waitHealth() {
  for (let i = 0; i < 100; i++) {
    if (app.exitCode !== null) throw new Error(`app exited ${app.exitCode}: ${appOutput}`);
    try { const r = await fetch(`${base}/health`); if (r.ok) return; } catch {}
    await delay(50);
  }
  throw new Error('app did not become healthy');
}
async function api(name, data, token) {
  const r = await fetch(`${base}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json() };
}

test('isolated HTTP integration smoke', async t => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'coc-api-test-'));
  const port = await freePort(), clashPort = await freePort();
  clash = require('node:http').createServer((req, res) => {
    if (req.url.startsWith('/locations')) locationRequests++;
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(req.url.includes('/players/') ? { tag: '#TEST1', name: 'Test Player', townHallLevel: 16, heroes: [] } : { items: [], paging: {} }));
    }, 25);
  }).listen(clashPort, '127.0.0.1');
  await once(clash, 'listening');
  base = `http://127.0.0.1:${port}`;
  app = spawn(process.execPath, ['src/index.js'], { cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', SQLITE_PATH: path.join(work, 'isolated.sqlite'), TOKEN_SECRET: 'test-secret-not-production', ALLOW_DEV_LOGIN: '1', COC_PROXY_BASE_URL: `http://127.0.0.1:${clashPort}`, ENV_FILE: path.join(work, 'no-env-file') }, stdio: 'pipe' });
  t.after(async () => { if (app && app.exitCode === null) { app.kill('SIGTERM'); await Promise.race([once(app, 'exit'), delay(2000)]); } if (clash?.listening) await new Promise(r => clash.close(r)); fs.rmSync(work, { recursive: true, force: true }); });
  app.stderr.on('data', b => { appOutput += b.toString(); }); app.stdout.on('data', b => { appOutput += b.toString(); });
  await waitHealth();
  const Database = require('better-sqlite3');
  const testDb = new Database(path.join(work, 'isolated.sqlite'), { readonly: true });
  try {
    const armyPlan = testDb.prepare('EXPLAIN QUERY PLAN SELECT id FROM coc_saved_armies WHERE _openid = ? ORDER BY created_at DESC LIMIT ?').all('dev-smoke-user', 200);
    const layoutPlan = testDb.prepare('EXPLAIN QUERY PLAN SELECT id FROM coc_saved_layouts WHERE _openid = ? ORDER BY created_at DESC LIMIT ?').all('dev-smoke-user', 100);
    assert.ok(armyPlan.some(row => row.detail.includes('idx_saved_armies_owner_created')), JSON.stringify(armyPlan));
    assert.ok(layoutPlan.some(row => row.detail.includes('idx_saved_layouts_owner_created')), JSON.stringify(layoutPlan));
  } finally { testDb.close(); }
  const healthResponse = await fetch(`${base}/health`); assert.equal(healthResponse.headers.get('x-content-type-options'), 'nosniff'); assert.equal(healthResponse.headers.get('x-frame-options'), 'DENY');
  const services = ['cocApiService','userService','accountService','clanService','signupService','groupService','leagueService','adminService','leagueBattleService','rankService','cacheWarmService','cwlReportService','toolboxService'];
  for (const name of services) { const r = await api(name, { action: 'health' }); assert.equal(r.status, 200, name); assert.equal(r.body.ok, true, name); }
  assert.equal((await api('userService', { action: 'getProfile' })).status, 401);
  assert.equal((await api('toolboxService', { action: 'listArmies' })).status, 401);
  const login = await fetch(`${base}/api/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ openid: 'dev-smoke-user' }) });
  assert.equal(login.status, 200); const token = (await login.json()).token; assert.ok(token);
  const profile = await api('userService', { action: 'updateProfile', nickName: 'Smoke User' }, token); assert.equal(profile.body.ok, true);
  assert.equal((await api('userService', { action: 'getProfile' }, token)).body.profile.nickName, 'Smoke User');
  const group = await api('groupService', { action: 'createGroup', name: 'Smoke Group' }, token); assert.equal(group.body.ok, true); const groupId = group.body.groupId;
  const invite = await api('groupService', { action: 'createGroupInvite', groupId }, token); assert.equal(invite.body.ok, true);
  const inviteInfo = await api('groupService', { action: 'getInviteInfo', groupId, token: invite.body.inviteToken }, token); assert.equal(inviteInfo.body.ok, true, JSON.stringify({ invite: invite.body, inviteInfo }));
  const league = await api('leagueService', { action: 'openMonthlyLeague', groupId, title: 'Smoke League', season: '2099-01', signupDeadline: '2099-01-31T23:59:00Z', clans: [{ clanTag: '#TEST1', clanName: 'Test Clan' }] }, token);
  assert.equal(league.body.ok, true); const eventId = league.body.id;
  const publicEvents = await api('leagueService', { action: 'listOpenEvents' });
  assert.equal(publicEvents.body.ok, true);
  assert.equal(publicEvents.body.events.some(item => item._id === eventId), true);
  assert.equal(JSON.stringify(publicEvents.body.events).includes(league.body.event.joinToken), false);
  assert.equal(JSON.stringify(publicEvents.body.events).includes(league.body.event.joinCode), false);
  const joined = await api('signupService', { action: 'submitSignup', eventId, playerTag: '#TEST2', signupClanTag: '#TEST1' }, token);
  assert.equal(joined.body.ok, true);
  const status = await api('leagueService', { action: 'getMySignupStatus', eventId, playerTag: '#TEST2' }, token); assert.equal(status.body.signedUp, true);
  const denied = await api('adminService', { action: 'checkAdmin', adminCode: 'definitely-wrong' }, token); assert.equal(denied.body.ok, false);
  const manifest = await api('cocApiService', { action: 'getIconManifest' }); assert.equal(manifest.status, 200); assert.equal(manifest.body.ok, true);
  const armyMap = await api('cocApiService', { action: 'getArmyIdMap' }); assert.equal(armyMap.status, 200); assert.equal(armyMap.body.ok, true); assert.ok(armyMap.body.data && armyMap.body.data.heroes);
  const icon = await fetch(`${base}/icons/heroes/archer-queen.png`); assert.equal(icon.status, 200);
  const external = await api('cocApiService', { action: 'getLocations', limit: 1 }); assert.equal(external.status, 200); assert.equal(external.body.ok, true); assert.ok(external.body.data && typeof external.body.data === 'object');
  locationRequests = 0;
  const concurrentLocations = await Promise.all([
    api('cocApiService', { action: 'getLocations', limit: 2, forceRefresh: true }),
    api('cocApiService', { action: 'getLocations', limit: 2, forceRefresh: true }),
    api('cocApiService', { action: 'getLocations', limit: 2, forceRefresh: true }),
  ]);
  assert.ok(concurrentLocations.every(result => result.status === 200 && result.body.ok), JSON.stringify(concurrentLocations));
  assert.equal(locationRequests, 1, '相同缓存键的并发强制刷新应只请求一次上游');
  const syncA = await api('toolboxService', { action: 'syncArmies', armies: [{ title: 'Smoke Army', category: 'legend', code: 'u10x5s2x2' }] }, token);
  assert.equal(syncA.status, 200); assert.equal(syncA.body.ok, true); assert.equal(syncA.body.armies.length, 1);
  const syncL = await api('toolboxService', { action: 'syncLayouts', layouts: [{ name: 'Smoke Layout', type: 'war', link: 'https://link.clashofclans.com/cn?action=OpenLayout&id=TH19' }] }, token);
  assert.equal(syncL.status, 200); assert.equal(syncL.body.ok, true); assert.equal(syncL.body.layouts.length, 1);
  await api('accountService', { action: 'getPlayerFull', playerTag: '#TEST1', forceRefresh: true }, token);
  const snaps = await api('accountService', { action: 'getPlayerSnapshots', playerTag: '#TEST1', days: 30 }, token);
  assert.equal(snaps.status, 200); assert.equal(snaps.body.ok, true); assert.equal(snaps.body.snapshots.length, 1);
});
