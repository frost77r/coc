'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const wxSubscribe = require('../src/wxSubscribeClient');

test('wxSubscribeClient clamps thing* fields to <=20 chars and formats Shanghai time', () => {
  assert.equal(wxSubscribe.clampThing('这是一个非常非常长超过二十个字数的部落冲突账号与升级描述'), '这是一个非常非常长超过二十个字数的部落…');
  assert.equal(wxSubscribe.clampThing('多人箭塔 Lv.5'), '多人箭塔 Lv.5');
  const payload = wxSubscribe.buildSubscribePayloadData({
    accountLabel: 'Frost(国际服)',
    itemSummary: '多人箭塔 Lv.5 等2项',
    finishAtMs: Date.UTC(2026, 11, 26, 4, 30, 0), // 12:30 Asia/Shanghai
    note: '打开查看详情并开启下一项升级',
  });
  assert.equal(payload.thing1.value, 'Frost(国际服)');
  assert.equal(payload.thing2.value, '多人箭塔 Lv.5 等2项');
  assert.equal(payload.time3.value, '2026-12-26 12:30');
  assert.ok(payload.thing4.value.length <= 20);
});

test('reminderService sync, subscribe, merge-dispatch, quota decrement and auth guards (mock db)', async () => {
  let seqId = 1;
  const reminders = [];
  const quotas = new Map();
  let fakeNow = 1798200000000;

  const mockDb = {
    transaction: (fn) => (...args) => fn(...args),
    prepare: (sql) => {
      if (sql.includes('FROM upgrade_subscribe_quotas WHERE openid = ? AND template_id = ?')) {
        return { get: (openid, tpl) => quotas.get(`${openid}|${tpl}`) || null };
      }
      if (sql.includes("SET status = 'superseded'")) {
        return {
          run: (ts, openid, tag) => {
            let changes = 0;
            for (const r of reminders) {
              if (r.openid === openid && r.player_tag === tag && r.status === 'pending') {
                r.status = 'superseded';
                r.updated_at = ts;
                changes += 1;
              }
            }
            return { changes };
          },
        };
      }
      if (sql.includes('INSERT INTO upgrade_reminders')) {
        return {
          run: (openid, tag, name, region, itemKey, itemName, fromLv, toLv, trackLabel, exportTs, finishAtMs, createdAt, updatedAt) => {
            const existing = reminders.find((r) => r.openid === openid && r.player_tag === tag && r.item_key === itemKey && r.finish_at_ms === finishAtMs);
            if (existing) {
              existing.player_name = name;
              existing.item_name = itemName;
              existing.export_ts = exportTs;
              if (existing.status !== 'sent' && existing.status !== 'dismissed') existing.status = 'pending';
              existing.updated_at = updatedAt;
            } else {
              reminders.push({
                id: seqId++,
                openid,
                player_tag: tag,
                player_name: name,
                region,
                item_key: itemKey,
                item_name: itemName,
                from_lv: fromLv,
                to_lv: toLv,
                track_label: trackLabel,
                export_ts: exportTs,
                finish_at_ms: finishAtMs,
                status: 'pending',
                sent_at: null,
                created_at: createdAt,
                updated_at: updatedAt,
              });
            }
            return { changes: 1 };
          },
        };
      }
      if (sql.includes('INSERT INTO upgrade_subscribe_quotas') && sql.includes('remaining_quota = excluded.remaining_quota')) {
        return {
          run: (openid, tpl, quota, subTs, updTs) => {
            quotas.set(`${openid}|${tpl}`, {
              openid,
              template_id: tpl,
              remaining_quota: quota,
              enabled: 1,
              last_subscribed_at: subTs,
              last_sent_at: 0,
              updated_at: updTs,
            });
            return { changes: 1 };
          },
        };
      }
      if (sql.includes('INSERT INTO upgrade_subscribe_quotas') && sql.includes('enabled = excluded.enabled')) {
        return {
          run: (openid, tpl, enabled, updTs) => {
            const k = `${openid}|${tpl}`;
            const prev = quotas.get(k);
            quotas.set(k, {
              openid,
              template_id: tpl,
              remaining_quota: prev ? prev.remaining_quota : 0,
              enabled,
              last_subscribed_at: prev ? prev.last_subscribed_at : 0,
              last_sent_at: prev ? prev.last_sent_at : 0,
              updated_at: updTs,
            });
            return { changes: 1 };
          },
        };
      }
      if (sql.includes("SET status = 'expired'")) {
        return {
          run: (ts, cutoff) => {
            let changes = 0;
            for (const r of reminders) {
              if (r.status === 'pending' && r.finish_at_ms < cutoff) {
                r.status = 'expired';
                r.updated_at = ts;
                changes += 1;
              }
            }
            return { changes };
          },
        };
      }
      if (sql.includes('INNER JOIN upgrade_subscribe_quotas')) {
        return {
          all: (tpl, ts) => reminders.filter((r) => {
            if (r.status !== 'pending' || r.finish_at_ms > ts) return false;
            const q = quotas.get(`${r.openid}|${tpl}`);
            return q && q.enabled === 1 && q.remaining_quota > 0;
          }),
        };
      }
      if (sql.includes('AND finish_at_ms > ? AND finish_at_ms <= ?')) {
        return {
          all: (openid, tag, fromMs, toMs) => reminders.filter(
            (r) => r.openid === openid && r.player_tag === tag && r.status === 'pending' && r.finish_at_ms > fromMs && r.finish_at_ms <= toMs
          ),
        };
      }
      if (sql.includes("SET status = 'sent'")) {
        return {
          run: (sentAt, updAt, id) => {
            const r = reminders.find((x) => x.id === id);
            if (r) { r.status = 'sent'; r.sent_at = sentAt; r.updated_at = updAt; }
            return { changes: r ? 1 : 0 };
          },
        };
      }
      if (sql.includes('remaining_quota = MAX(0, remaining_quota - 1)')) {
        return {
          run: (sentAt, updAt, openid, tpl) => {
            const q = quotas.get(`${openid}|${tpl}`);
            if (q) { q.remaining_quota = Math.max(0, q.remaining_quota - 1); q.last_sent_at = sentAt; q.updated_at = updAt; }
            return { changes: 1 };
          },
        };
      }
      if (sql.includes("SET status = 'dismissed'")) {
        return {
          run: (...args) => {
            const ts = args[0];
            const openid = args[1];
            const tag = args[2];
            let changes = 0;
            for (const r of reminders) {
              if (r.openid === openid && r.player_tag === tag && (r.status === 'pending' || r.status === 'sent')) {
                r.status = 'dismissed';
                r.updated_at = ts;
                changes += 1;
              }
            }
            return { changes };
          },
        };
      }
      return { get: () => ({ c: reminders.filter((r) => r.status === 'pending').length }), all: () => [], run: () => ({ changes: 0 }) };
    },
  };

  const dbPath = require.resolve('../src/db');
  const cfgPath = require.resolve('../src/config');
  const svcPath = require.resolve('../src/handlers/reminderService');
  const origDb = require.cache[dbPath];
  const origCfg = require.cache[cfgPath];
  const origSvc = require.cache[svcPath];

  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { getDb: () => mockDb, now: () => fakeNow } };
  require.cache[cfgPath] = {
    id: cfgPath,
    filename: cfgPath,
    loaded: true,
    exports: { ...require('../src/config'), wxSubscribeTemplateId: 'TPL_TEST_001', wxSubscribePage: 'pages/toolbox/upgrade-alerts/index' },
  };
  delete require.cache[svcPath];

  try {
    const { reminderService, dispatchDueReminders } = require('../src/handlers/reminderService');

    // Anonymous getConfig OK
    const cfgRes = await reminderService({ action: 'getConfig', data: {} });
    assert.equal(cfgRes.ok, true);
    assert.equal(cfgRes.data.configured, true);
    assert.equal(cfgRes.data.templateId, 'TPL_TEST_001');

    // Unauthenticated syncUpgrades rejected 401
    await assert.rejects(
      () => reminderService({ action: 'syncUpgrades', data: { playerTag: '#G0UQ9R2UP', items: [] } }),
      (err) => err && err.status === 401
    );

    // External dispatchDueReminders rejected 403
    await assert.rejects(
      () => reminderService({ action: 'dispatchDueReminders', openid: 'u1', data: {} }),
      (err) => err && err.status === 403
    );

    // Sync 2 upgrades on same account finishing within 5 minutes of each other
    const syncRes = await reminderService({
      action: 'syncUpgrades',
      openid: 'u1',
      data: {
        playerTag: '#G0UQ9R2UP',
        playerName: 'Frost',
        region: 'global',
        exportTs: Math.floor(fakeNow / 1000),
        items: [
          { itemKey: 'bld_1', itemName: '多人箭塔', fromLv: 4, toLv: 5, trackLabel: '建筑工人', finishAtMs: fakeNow + 60_000 },
          { itemKey: 'pet_1', itemName: '大牦', fromLv: 10, toLv: 11, trackLabel: '战宠小屋', finishAtMs: fakeNow + 300_000 },
        ],
      },
    });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.syncedCount, 2);

    // Record 2 subscription credits
    const subRes = await reminderService({ action: 'recordSubscription', openid: 'u1', data: { delta: 2 } });
    assert.equal(subRes.ok, true);
    assert.equal(subRes.remainingQuota, 2);

    // Advance time so bld_1 is due and pet_1 is within 10-min merge window
    fakeNow += 90_000;
    const sentPayloads = [];
    const dispRes = await dispatchDueReminders({}, {
      templateId: 'TPL_TEST_001',
      sendSubscribeMessage: async (msg) => {
        sentPayloads.push(msg);
        return { ok: true, errcode: 0 };
      },
    });
    assert.equal(dispRes.ok, true);
    assert.equal(dispRes.sentCount, 1);
    assert.equal(sentPayloads.length, 1);
    assert.ok(sentPayloads[0].data.thing2.value.includes('等2项'), 'merged both upgrades into 1 summary notification');
    assert.equal(reminders.filter((r) => r.status === 'sent').length, 2);

    // Quota decremented from 2 -> 1
    const afterCfg = await reminderService({ action: 'getConfig', openid: 'u1', data: {} });
    assert.equal(afterCfg.data.remainingQuota, 1);

    // Toggle push off
    const offRes = await reminderService({ action: 'togglePush', openid: 'u1', data: { enabled: false } });
    assert.equal(offRes.pushEnabled, false);
    assert.equal(offRes.remainingQuota, 1);
  } finally {
    delete require.cache[svcPath];
    if (origDb) require.cache[dbPath] = origDb; else delete require.cache[dbPath];
    if (origCfg) require.cache[cfgPath] = origCfg; else delete require.cache[cfgPath];
    if (origSvc) require.cache[svcPath] = origSvc;
  }
});
