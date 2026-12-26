'use strict';

/**
 * 升级完工通知服务（reminderService）
 * - getConfig: 返回微信订阅消息配置状态与当前用户剩余推送额度（匿名可读配置开关）
 * - syncUpgrades: 前端导入/更新村庄 JSON 时同步某账号的进行中升级预计完工时间
 * - recordSubscription: 记录用户一次 wx.requestSubscribeMessage 授权（累加发送配额）
 * - togglePush: 开关微信推送（不清空已攒配额）
 * - listMyReminders: 查询当前用户云端待推送与已推送提醒
 * - dismissReminder: 标记某条或某账号已完工项为已处理
 * - dispatchDueReminders: 内部定时调度器专用（ctx.internal === true），合并同一账号到期项目下发微信服务通知
 */
const { getDb, now } = require('../db');
const config = require('../config');
const wxSubscribe = require('../wxSubscribeClient');

const ACTIONS = [
  'getConfig',
  'syncUpgrades',
  'recordSubscription',
  'togglePush',
  'listMyReminders',
  'dismissReminder',
  'dispatchDueReminders',
  'health',
];

const MAX_SYNC_ITEMS = 24;
const MAX_QUOTA = 50;
const STALE_EXPIRE_MS = 24 * 3600 * 1000;
const MERGE_WINDOW_MS = 10 * 60 * 1000; // 同账号 10 分钟内先后完工的合并为一条推送，避免刷屏

function requireOpenid(ctx) {
  if (!ctx.openid) {
    const err = new Error('未登录或登录已过期');
    err.status = 401;
    throw err;
  }
  return ctx.openid;
}

function normalizeTag(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  return s.startsWith('#') ? s : `#${s}`;
}

function getQuotaRow(openid, templateId) {
  if (!openid || !templateId) return null;
  return getDb()
    .prepare('SELECT openid, template_id, remaining_quota, enabled, last_subscribed_at, last_sent_at FROM upgrade_subscribe_quotas WHERE openid = ? AND template_id = ?')
    .get(openid, templateId) || null;
}

function getConfig(ctx) {
  const templateId = config.wxSubscribeTemplateId || '';
  const configured = !!templateId;
  let remainingQuota = 0;
  let pushEnabled = true;
  if (configured && ctx.openid) {
    const row = getQuotaRow(ctx.openid, templateId);
    if (row) {
      remainingQuota = Math.max(0, Number(row.remaining_quota || 0));
      pushEnabled = Number(row.enabled) !== 0;
    }
  }
  return {
    ok: true,
    data: {
      configured,
      templateId,
      page: config.wxSubscribePage || 'pages/toolbox/upgrade-alerts/index',
      remainingQuota,
      pushEnabled,
    },
  };
}

function syncUpgrades(ctx, event) {
  const openid = requireOpenid(ctx);
  const playerTag = normalizeTag(event.playerTag || event.tag);
  if (!playerTag) return { ok: false, message: '缺少账号标签' };
  const playerName = String(event.playerName || playerTag).trim().slice(0, 40);
  const region = event.region === 'cn' ? 'cn' : 'global';
  const exportTs = Math.max(0, Math.floor(Number(event.exportTs || 0)));
  const rawItems = Array.isArray(event.items) ? event.items.slice(0, MAX_SYNC_ITEMS) : [];
  const ts = now();

  const db = getDb();
  const tx = db.transaction(() => {
    // 同一账号新导入 JSON 时，把旧的 pending 记录标记为 superseded（保留已 sent/dismissed 记录）
    db.prepare(`UPDATE upgrade_reminders
      SET status = 'superseded', updated_at = ?
      WHERE openid = ? AND player_tag = ? AND status = 'pending'`)
      .run(ts, openid, playerTag);

    const insertStmt = db.prepare(`INSERT INTO upgrade_reminders
      (openid, player_tag, player_name, region, item_key, item_name, from_lv, to_lv, track_label, export_ts, finish_at_ms, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
      ON CONFLICT(openid, player_tag, item_key, finish_at_ms) DO UPDATE SET
        player_name = excluded.player_name,
        region = excluded.region,
        item_name = excluded.item_name,
        from_lv = excluded.from_lv,
        to_lv = excluded.to_lv,
        track_label = excluded.track_label,
        export_ts = excluded.export_ts,
        status = CASE WHEN upgrade_reminders.status IN ('sent', 'dismissed') THEN upgrade_reminders.status ELSE 'pending' END,
        updated_at = excluded.updated_at`);

    let synced = 0;
    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const itemKey = String(it.itemKey || it.key || '').trim().slice(0, 80);
      const itemName = String(it.itemName || it.name || '').trim().slice(0, 40);
      const finishAtMs = Math.floor(Number(it.finishAtMs || 0));
      if (!itemKey || !itemName || finishAtMs <= ts - STALE_EXPIRE_MS) continue;
      insertStmt.run(
        openid,
        playerTag,
        playerName,
        region,
        itemKey,
        itemName,
        Math.max(0, Math.floor(Number(it.fromLv || 0))),
        Math.max(0, Math.floor(Number(it.toLv || 0))),
        String(it.trackLabel || '').trim().slice(0, 20),
        exportTs,
        finishAtMs,
        ts,
        ts,
      );
      synced += 1;
    }
    return synced;
  });

  const syncedCount = tx();
  return { ok: true, syncedCount, playerTag };
}

function recordSubscription(ctx, event) {
  const openid = requireOpenid(ctx);
  const templateId = String(event.templateId || config.wxSubscribeTemplateId || '').trim();
  if (!templateId) return { ok: false, message: '未配置订阅消息模板 ID' };
  const delta = Math.min(10, Math.max(1, Math.floor(Number(event.delta || 1))));
  const ts = now();

  const db = getDb();
  const existing = getQuotaRow(openid, templateId);
  const nextQuota = Math.min(MAX_QUOTA, (existing ? Math.max(0, Number(existing.remaining_quota || 0)) : 0) + delta);

  db.prepare(`INSERT INTO upgrade_subscribe_quotas
    (openid, template_id, remaining_quota, enabled, last_subscribed_at, last_sent_at, updated_at)
    VALUES (?, ?, ?, 1, ?, 0, ?)
    ON CONFLICT(openid, template_id) DO UPDATE SET
      remaining_quota = excluded.remaining_quota,
      enabled = 1,
      last_subscribed_at = excluded.last_subscribed_at,
      updated_at = excluded.updated_at`)
    .run(openid, templateId, nextQuota, ts, ts);

  return { ok: true, remainingQuota: nextQuota, pushEnabled: true };
}

function togglePush(ctx, event) {
  const openid = requireOpenid(ctx);
  const templateId = config.wxSubscribeTemplateId || '';
  if (!templateId) return { ok: false, message: '未配置订阅消息模板 ID' };
  const enabled = event.enabled ? 1 : 0;
  const ts = now();

  getDb()
    .prepare(`INSERT INTO upgrade_subscribe_quotas
      (openid, template_id, remaining_quota, enabled, last_subscribed_at, last_sent_at, updated_at)
      VALUES (?, ?, 0, ?, 0, 0, ?)
      ON CONFLICT(openid, template_id) DO UPDATE SET
        enabled = excluded.enabled,
        updated_at = excluded.updated_at`)
    .run(openid, templateId, enabled, ts);

  const row = getQuotaRow(openid, templateId);
  return {
    ok: true,
    pushEnabled: enabled === 1,
    remainingQuota: row ? Math.max(0, Number(row.remaining_quota || 0)) : 0,
  };
}

function listMyReminders(ctx) {
  const openid = requireOpenid(ctx);
  const rows = getDb()
    .prepare(`SELECT id, player_tag, player_name, region, item_key, item_name, from_lv, to_lv, track_label, export_ts, finish_at_ms, status, sent_at
      FROM upgrade_reminders
      WHERE openid = ? AND status IN ('pending', 'sent')
      ORDER BY finish_at_ms ASC
      LIMIT 80`)
    .all(openid);
  const cfg = getConfig(ctx).data;
  return {
    ok: true,
    data: {
      ...cfg,
      items: rows.map((r) => ({
        id: r.id,
        playerTag: r.player_tag,
        playerName: r.player_name,
        region: r.region,
        itemKey: r.item_key,
        itemName: r.item_name,
        fromLv: r.from_lv,
        toLv: r.to_lv,
        trackLabel: r.track_label,
        exportTs: r.export_ts,
        finishAtMs: r.finish_at_ms,
        status: r.status,
        sentAt: r.sent_at || 0,
      })),
    },
  };
}

function dismissReminder(ctx, event) {
  const openid = requireOpenid(ctx);
  const playerTag = normalizeTag(event.playerTag || event.tag);
  const itemKey = String(event.itemKey || '').trim();
  const ts = now();
  const db = getDb();
  let changes = 0;
  if (playerTag && itemKey) {
    changes = db.prepare(`UPDATE upgrade_reminders SET status = 'dismissed', updated_at = ?
      WHERE openid = ? AND player_tag = ? AND item_key = ? AND status IN ('pending', 'sent')`)
      .run(ts, openid, playerTag, itemKey).changes;
  } else if (playerTag) {
    changes = db.prepare(`UPDATE upgrade_reminders SET status = 'dismissed', updated_at = ?
      WHERE openid = ? AND player_tag = ? AND finish_at_ms <= ? AND status IN ('pending', 'sent')`)
      .run(ts, openid, playerTag, ts).changes;
  }
  return { ok: true, dismissed: changes };
}

async function dispatchDueReminders(event = {}, deps = {}) {
  const templateId = (deps.templateId !== undefined ? deps.templateId : config.wxSubscribeTemplateId) || '';
  if (!templateId) {
    return { ok: true, skipped: true, reason: 'template_not_configured', sentCount: 0, expiredCount: 0 };
  }
  const sendFn = deps.sendSubscribeMessage || wxSubscribe.sendSubscribeMessage;
  const ts = now();
  const db = getDb();

  // 1. 超过 24 小时仍未发出的陈旧记录自动标记 expired，防止补发骚扰
  const expiredCount = db.prepare(`UPDATE upgrade_reminders
    SET status = 'expired', updated_at = ?
    WHERE status = 'pending' AND finish_at_ms < ?`)
    .run(ts, ts - STALE_EXPIRE_MS).changes;

  // 2. 查出已到点（以及同一账号 10 分钟内即将顺带完工的）记录
  const dueRows = db.prepare(`SELECT r.id, r.openid, r.player_tag, r.player_name, r.region, r.item_name, r.from_lv, r.to_lv, r.track_label, r.finish_at_ms
    FROM upgrade_reminders r
    INNER JOIN upgrade_subscribe_quotas q
      ON q.openid = r.openid AND q.template_id = ? AND q.enabled = 1 AND q.remaining_quota > 0
    WHERE r.status = 'pending' AND r.finish_at_ms <= ?
    ORDER BY r.finish_at_ms ASC
    LIMIT 200`)
    .all(templateId, ts);

  if (!dueRows.length) {
    return { ok: true, sentCount: 0, expiredCount, checkedGroups: 0 };
  }

  // 按 openid + player_tag 聚合，同时捞出同账号 10 分钟窗口内即将完工的条目一并合并，避免刷屏
  const groups = new Map();
  for (const row of dueRows) {
    const gk = `${row.openid}|${row.player_tag}`;
    if (!groups.has(gk)) {
      groups.set(gk, { openid: row.openid, playerTag: row.player_tag, playerName: row.player_name, region: row.region, rows: [] });
    }
    groups.get(gk).rows.push(row);
  }

  const nearStmt = db.prepare(`SELECT id, item_name, from_lv, to_lv, finish_at_ms
    FROM upgrade_reminders
    WHERE openid = ? AND player_tag = ? AND status = 'pending' AND finish_at_ms > ? AND finish_at_ms <= ?`);
  const markSentStmt = db.prepare(`UPDATE upgrade_reminders SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ?`);
  const decQuotaStmt = db.prepare(`UPDATE upgrade_subscribe_quotas
    SET remaining_quota = MAX(0, remaining_quota - 1), last_sent_at = ?, updated_at = ?
    WHERE openid = ? AND template_id = ?`);
  const zeroQuotaStmt = db.prepare(`UPDATE upgrade_subscribe_quotas
    SET remaining_quota = 0, updated_at = ?
    WHERE openid = ? AND template_id = ?`);

  let sentCount = 0;
  let failCount = 0;
  for (const grp of groups.values()) {
    const quotaRow = getQuotaRow(grp.openid, templateId);
    if (!quotaRow || Number(quotaRow.enabled) === 0 || Number(quotaRow.remaining_quota) <= 0) continue;

    const nearRows = nearStmt.all(grp.openid, grp.playerTag, ts, ts + MERGE_WINDOW_MS);
    const merged = grp.rows.concat(nearRows);
    const first = merged[0];
    const lvText = first.to_lv ? ` Lv.${first.to_lv}` : '';
    const itemSummary = merged.length > 1
      ? `${first.item_name}${lvText} 等${merged.length}项`
      : `${first.item_name}${lvText}`;
    const regionLabel = grp.region === 'cn' ? '国服' : '国际服';
    const accountLabel = `${grp.playerName || grp.playerTag}(${regionLabel})`;
    const data = wxSubscribe.buildSubscribePayloadData({
      accountLabel,
      itemSummary,
      finishAtMs: first.finish_at_ms,
      note: '打开查看详情并开启下一项升级',
    });

    try {
      const res = await sendFn({
        openid: grp.openid,
        templateId,
        page: `${config.wxSubscribePage || 'pages/toolbox/upgrade-alerts/index'}?tag=${encodeURIComponent(grp.playerTag)}`,
        data,
      });
      if (res && res.ok) {
        const markTx = db.transaction(() => {
          for (const r of merged) markSentStmt.run(ts, ts, r.id);
          decQuotaStmt.run(ts, ts, grp.openid, templateId);
        });
        markTx();
        sentCount += 1;
      } else {
        failCount += 1;
        if (res && res.quotaExhausted) {
          zeroQuotaStmt.run(ts, grp.openid, templateId);
        }
      }
    } catch (err) {
      failCount += 1;
      console.warn('[reminderService] dispatch failed:', err.message);
    }
  }

  return { ok: true, sentCount, failCount, expiredCount, checkedGroups: groups.size };
}

async function reminderService(ctx) {
  const action = ctx.action;
  const event = ctx.data || {};
  if (!ACTIONS.includes(action)) {
    return { ok: false, message: `未知 action: ${action}` };
  }
  if (action === 'health') {
    const db = getDb();
    let pendingCount = 0;
    let subscribedUsers = 0;
    try {
      pendingCount = Number((db.prepare("SELECT COUNT(1) AS c FROM upgrade_reminders WHERE status = 'pending'").get() || {}).c || 0);
      subscribedUsers = Number((db.prepare('SELECT COUNT(1) AS c FROM upgrade_subscribe_quotas WHERE enabled = 1 AND remaining_quota > 0').get() || {}).c || 0);
    } catch {}
    return {
      ok: true,
      service: 'reminderService',
      templateConfigured: !!config.wxSubscribeTemplateId,
      pendingCount,
      subscribedUsers,
    };
  }
  if (action === 'getConfig') return getConfig(ctx);
  if (action === 'syncUpgrades') return syncUpgrades(ctx, event);
  if (action === 'recordSubscription') return recordSubscription(ctx, event);
  if (action === 'togglePush') return togglePush(ctx, event);
  if (action === 'listMyReminders') return listMyReminders(ctx);
  if (action === 'dismissReminder') return dismissReminder(ctx, event);
  if (action === 'dispatchDueReminders') {
    if (!ctx.internal) {
      const err = new Error('仅允许内部调度任务触发');
      err.status = 403;
      throw err;
    }
    return await dispatchDueReminders(event);
  }
  return { ok: false, message: `未知 action: ${action}` };
}

module.exports = {
  reminderService,
  dispatchDueReminders,
};
