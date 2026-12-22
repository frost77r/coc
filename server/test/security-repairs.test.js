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
async function port() { const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening'); const value = server.address().port; await new Promise(resolve => server.close(resolve)); return value; }
async function api(base, service, data, token) { const response = await fetch(`${base}/api/${service}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data) }); return { status: response.status, body: await response.json() }; }
test('security repair regressions use isolated sqlite and random port', async t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'coc-repair-test-'));
  const apiPort = await port(), clashPort = await port();
  const clash = require('node:http').createServer((request, response) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(request.url.includes('/players/') ? { tag: '#TEST1', name: 'Test Player', townHallLevel: 16, heroes: [] } : { items: [] })); }).listen(clashPort, '127.0.0.1');
  await once(clash, 'listening');
  const base = `http://127.0.0.1:${apiPort}`;
  const app = spawn('/opt/node22/bin/node', ['src/index.js'], { cwd: root, env: { ...process.env, PORT: String(apiPort), HOST: '127.0.0.1', SQLITE_PATH: path.join(work, 'isolated.sqlite'), TOKEN_SECRET: 'repair-test-only', ALLOW_DEV_LOGIN: '1', COC_PROXY_BASE_URL: `http://127.0.0.1:${clashPort}`, ENV_FILE: path.join(work, 'missing-env') }, stdio: 'pipe' });
  let output = ''; app.stdout.on('data', chunk => { output += chunk; }); app.stderr.on('data', chunk => { output += chunk; });
  t.after(async () => { if (app.exitCode === null) { app.kill('SIGTERM'); await Promise.race([once(app, 'exit'), delay(2000)]); } if (clash.listening) await new Promise(resolve => clash.close(resolve)); fs.rmSync(work, { recursive: true, force: true }); });
  for (let attempt = 0; attempt < 100; attempt++) { if (app.exitCode !== null) throw new Error(`app exited ${app.exitCode}: ${output}`); try { if ((await fetch(`${base}/health`)).ok) break; } catch {} await delay(50); }
  assert.equal((await fetch(`${base}/health`)).status, 200);
  const login = await fetch(`${base}/api/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ openid: 'dev-repair-owner' }) });
  const token = (await login.json()).token; assert.ok(token);
  const group = await api(base, 'groupService', { action: 'createGroup', name: 'Repair Group' }, token); assert.equal(group.body.ok, true); const groupId = group.body.groupId;
  const league = await api(base, 'leagueService', { action: 'openMonthlyLeague', groupId, title: 'Repair League', season: '2099-01', signupDeadline: '2099-01-31T23:59:00Z', clans: [{ clanTag: '#TEST1', clanName: 'Test Clan' }] }, token); assert.equal(league.body.ok, true); const eventId = league.body.id;
  const anonymousEvents = await api(base, 'leagueService', { action: 'listOpenEvents' }); assert.equal(anonymousEvents.body.ok, true); const publicText = JSON.stringify(anonymousEvents.body.events); assert.equal(publicText.includes(league.body.event.joinToken), false); assert.equal(publicText.includes(league.body.event.joinCode), false);
  const signup = await api(base, 'signupService', { action: 'submitSignup', eventId, playerTag: '#TEST1', signupClanTag: '#TEST1' }, token); assert.equal(signup.body.ok, true);
  const assigned = await api(base, 'leagueService', { action: 'assignClan', signupId: signup.body.id, assignedClanTag: '#TEST1', assignedClanName: 'Test Clan' }, token); assert.equal(assigned.body.ok, true);
  const edited = await api(base, 'signupService', { action: 'submitSignup', eventId, playerTag: '#TEST1', signupClanTag: '#TEST1', resetAssigned: true }, token); assert.equal(edited.body.ok, true);
  const signupRow = await api(base, 'leagueService', { action: 'listEventSignups', eventId }, token); assert.equal(signupRow.body.signups[0].assignedClanTag, '#TEST1');
  assert.equal((await api(base, 'leagueService', { action: 'getSignupEntryForPlayer', playerTag: '#TEST1' })).status, 401);
  assert.equal((await api(base, 'leagueBattleService', { action: 'getLeagueRankBattleOverview', eventId })).status, 401);
  assert.equal((await api(base, 'cwlReportService', { action: 'generateCWLReport', clanTag: '#TEST1' })).status, 401);
  const departed = await api(base, 'groupService', { action: 'leaveGroup', groupId }, token); assert.equal(departed.body.ok, true);
  const eventUpdate = await api(base, 'leagueService', { action: 'updateEvent', eventId, title: 'Unauthorized update' }, token); assert.equal(eventUpdate.body.ok, false);
});
