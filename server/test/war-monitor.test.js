'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coc-war-monitor-'));
process.env.SQLITE_PATH = path.join(tmpDir, 'test.db');
process.env.WAR_MONITOR_TOKEN = 'test-monitor-secret-123';

const { initDatabase } = require('../src/db');
const { warMonitorService } = require('../src/handlers/warMonitorService');

initDatabase();

test('warMonitorService health and token check', async () => {
  const h = await warMonitorService({ action: 'health', data: {} });
  assert.equal(h.ok, true);
  assert.equal(h.tokenConfigured, true);

  await assert.rejects(
    () => warMonitorService({ action: 'reportSnapshot', data: { token: 'wrong', clan_tag: '#2QUC0000R' } }),
    (err) => err.status === 401
  );
});

test('warMonitorService reportSnapshot, diff, and getLatest', async () => {
  const first = await warMonitorService({
    action: 'reportSnapshot',
    data: {
      token: 'test-monitor-secret-123',
      clan_tag: '2quc0000r',
      our_clan: '心动',
      opp_clan: '对手',
      phase: 'battle_day',
      remaining_sec: 7200,
      members: [
        { pos: 1, name: '折剑听雨落', attacks_left: 2, stars_text: '0' },
        { pos: 2, name: '土豆大王', attacks_left: 1, stars_text: '3' },
      ],
    },
  });
  assert.equal(first.ok, true);
  assert.equal(first.clanTag, '#2QUC0000R');
  assert.equal(first.notAttackedCount, 2);

  // 第二次上报：1号打了一刀，2号打完了
  const second = await warMonitorService({
    action: 'reportSnapshot',
    data: {
      token: 'test-monitor-secret-123',
      clan_tag: '#2QUC0000R',
      our_clan: '心动',
      opp_clan: '对手',
      phase: 'battle_day',
      remaining_sec: 3600,
      members: [
        { pos: 1, name: '折剑听雨落', attacks_left: 1, stars_text: '3' },
        { pos: 2, name: '土豆大王', attacks_left: 0, stars_text: '6' },
      ],
    },
  });
  assert.equal(second.ok, true);
  assert.equal(second.notAttackedCount, 1);
  assert.equal(second.attackDelta.length, 2);
  assert.deepEqual(
    second.attackDelta.map((d) => ({ pos: d.pos, used: d.used, attacks_left: d.attacks_left })),
    [
      { pos: 1, used: 1, attacks_left: 1 },
      { pos: 2, used: 1, attacks_left: 0 },
    ]
  );

  // 未登录查询应 401
  await assert.rejects(
    () => warMonitorService({ action: 'getLatest', data: { clanTag: '#2QUC0000R' } }),
    (err) => err.status === 401
  );

  // 已登录查询
  const latest = await warMonitorService({
    action: 'getLatest',
    openid: 'o_test_user',
    data: { clanTag: '#2QUC0000R' },
  });
  assert.equal(latest.ok, true);
  assert.equal(latest.snapshot.phase, 'battle_day');
  assert.equal(latest.members.length, 2);
  assert.equal(latest.notAttacked.length, 1);
  assert.equal(latest.notAttacked[0].pos, 1);
});

test('warMonitorService records alerts on login_page', async () => {
  const res = await warMonitorService({
    action: 'reportSnapshot',
    data: {
      token: 'test-monitor-secret-123',
      clan_tag: '#2QUC0000R',
      alert: 'login_page',
    },
  });
  assert.equal(res.ok, true);
  const alerts = await warMonitorService({
    action: 'listAlerts',
    openid: 'o_test_user',
    data: { clanTag: '#2QUC0000R' },
  });
  assert.equal(alerts.ok, true);
  assert.equal(alerts.items.length, 1);
  assert.equal(alerts.items[0].alert_type, 'login_page');
});
