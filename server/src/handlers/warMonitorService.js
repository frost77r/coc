'use strict';
/**
 * 国服部落战只读监控上报与查询服务（供 AutoX.js 云手机 / 模拟器脚本调用）。
 *
 * - reportSnapshot：由脚本 POST /api/warMonitorService { action: 'reportSnapshot', token, ... }
 *   通过环境变量 WAR_MONITOR_TOKEN 做常量时间校验，不走微信用户 token。
 * - getLatest / listSnapshots / listAlerts：需微信小程序登录后查询。
 */
const crypto = require('node:crypto');
const { getDb, now, json, parseJson } = require('../db');
const config = require('../config');

const VALID_PHASES = new Set(['prep_day', 'battle_day', 'war_ended', 'not_in_war', 'unknown']);

function normalizeTag(tag) {
  const s = String(tag || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!s) return '';
  return s.startsWith('#') ? s : `#${s}`;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function requireMonitorToken(data) {
  const expected = (config.warMonitorToken || '').trim();
  if (!expected) {
    const err = new Error('服务端未配置 WAR_MONITOR_TOKEN');
    err.status = 503;
    throw err;
  }
  if (!safeEqual(data && data.token, expected)) {
    const err = new Error('监控上报令牌无效');
    err.status = 401;
    throw err;
  }
}

function requireLogin(ctx) {
  if (!ctx.openid) {
    const err = new Error('未登录或登录已过期');
    err.status = 401;
    throw err;
  }
}

function sanitizeMembers(rawMembers) {
  if (!Array.isArray(rawMembers)) return [];
  const out = [];
  const seen = new Set();
  let nextPos = 1;
  const pickNextPos = () => {
    while (seen.has(nextPos) && nextPos <= 50) nextPos++;
    return nextPos <= 50 ? nextPos : 0;
  };
  for (const m of rawMembers.slice(0, 60)) {
    if (!m || typeof m !== 'object') continue;
    let pos = Number(m.pos);
    if (!Number.isInteger(pos) || pos < 1 || pos > 50 || seen.has(pos)) {
      pos = pickNextPos();
    }
    if (!pos) continue;
    seen.add(pos);
    const attacksLeft = Math.max(0, Math.min(2, Number(m.attacks_left ?? m.attacksLeft ?? 0) || 0));
    const normStar = (v) => (v === null || v === undefined || v === '' ? null : Math.max(0, Math.min(3, Number(v) || 0)));
    const atk1 = normStar(m.atk1_stars ?? m.atk1Stars);
    const atk2 = normStar(m.atk2_stars ?? m.atk2Stars);
    out.push({
      pos,
      name: String(m.name || '').trim().slice(0, 64),
      attacks_left: attacksLeft,
      atk1_stars: atk1,
      atk2_stars: atk2,
      total_stars: (atk1 || 0) + (atk2 || 0),
      stars_text: String(m.stars_text || m.starsText || '').trim().slice(0, 16),
      attacks_raw: String(m.attacks_raw || m.attacksRaw || '').trim().slice(0, 128),
    });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

async function reportSnapshot(data) {
  requireMonitorToken(data);
  const db = getDb();
  const ts = now();
  const clanTag = normalizeTag(data.clan_tag || data.clanTag);
  const phase = VALID_PHASES.has(data.phase) ? data.phase : 'unknown';
  const alert = String(data.alert || '').trim().slice(0, 64);
  const capturedAt = Number(data.captured_at || data.capturedAt) || ts;
  const remainingSec = data.remaining_sec !== undefined && data.remaining_sec !== null && Number.isFinite(Number(data.remaining_sec))
    ? Math.max(0, Math.round(Number(data.remaining_sec)))
    : null;
  const members = sanitizeMembers(data.members);
  const notAttacked = members.length
    ? members.filter((m) => m.attacks_left > 0)
    : sanitizeMembers(data.not_attacked || data.notAttacked);
  const memberCount = Number.isFinite(Number(data.member_count)) ? Math.max(0, Math.round(Number(data.member_count))) : members.length;
  const notAttackedCount = Number.isFinite(Number(data.not_attacked_count))
    ? Math.max(0, Math.round(Number(data.not_attacked_count)))
    : notAttacked.length;

  // 计算与上一份成员快照的进攻变化
  let prevMembers = [];
  if (clanTag && members.length) {
    prevMembers = db.prepare('SELECT pos, name, attacks_left FROM war_monitor_members WHERE clan_tag = ?').all(clanTag);
  }
  const prevMap = new Map(prevMembers.map((m) => [m.pos, m]));
  const attackDelta = [];
  for (const m of members) {
    const prev = prevMap.get(m.pos);
    if (prev && prev.attacks_left > m.attacks_left) {
      attackDelta.push({
        pos: m.pos,
        name: m.name || prev.name,
        used: prev.attacks_left - m.attacks_left,
        attacks_left: m.attacks_left,
      });
    }
  }

  const rawSummary = data && data.summary && typeof data.summary === 'object' ? data.summary : {};
  const summary = {
    our_stars: Number.isFinite(Number(rawSummary.our_stars)) ? Number(rawSummary.our_stars) : null,
    opp_stars: Number.isFinite(Number(rawSummary.opp_stars)) ? Number(rawSummary.opp_stars) : null,
    our_destruction: Number.isFinite(Number(rawSummary.our_destruction)) ? Number(rawSummary.our_destruction) : null,
    opp_destruction: Number.isFinite(Number(rawSummary.opp_destruction)) ? Number(rawSummary.opp_destruction) : null,
  };

  const sanitizedRaw = {
    clan_tag: clanTag,
    our_clan: String(data.our_clan || '').trim().slice(0, 64),
    opp_clan: String(data.opp_clan || '').trim().slice(0, 64),
    phase,
    phase_raw: String(data.phase_raw || '').trim().slice(0, 64),
    remaining_sec: remainingSec,
    countdown_raw: String(data.countdown_raw || '').trim().slice(0, 64),
    summary,
    member_count: memberCount,
    not_attacked_count: notAttackedCount,
    not_attacked: notAttacked,
    members,
    alert,
    captured_at: capturedAt,
  };

  const tx = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO war_monitor_snapshots (
        clan_tag, our_clan, opp_clan, phase, phase_raw,
        remaining_sec, countdown_raw, member_count, not_attacked_count,
        alert, captured_at, raw_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      clanTag,
      sanitizedRaw.our_clan,
      sanitizedRaw.opp_clan,
      phase,
      sanitizedRaw.phase_raw,
      remainingSec,
      sanitizedRaw.countdown_raw,
      memberCount,
      notAttackedCount,
      alert,
      capturedAt,
      json(sanitizedRaw, {}),
      ts
    );

    if (clanTag && members.length) {
      const upsert = db.prepare(`
        INSERT INTO war_monitor_members (clan_tag, pos, name, attacks_left, stars_text, attacks_raw, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(clan_tag, pos) DO UPDATE SET
          name = excluded.name,
          attacks_left = excluded.attacks_left,
          stars_text = excluded.stars_text,
          attacks_raw = excluded.attacks_raw,
          updated_at = excluded.updated_at
      `);
      for (const m of members) {
        upsert.run(clanTag, m.pos, m.name, m.attacks_left, m.stars_text, m.attacks_raw, ts);
      }
      // 移除已不在本场名单中的旧序号（如从 30v30 变成 15v15）
      db.prepare('DELETE FROM war_monitor_members WHERE clan_tag = ? AND pos > ?').run(clanTag, members.length);
    }

    if (alert) {
      db.prepare('INSERT INTO war_monitor_alerts (clan_tag, alert_type, message, created_at) VALUES (?, ?, ?, ?)').run(
        clanTag,
        alert,
        alert === 'login_page' ? '监控账号登录态已失效，需要手动重登' : `监控上报异常: ${alert}`,
        ts
      );
    }

    return Number(info.lastInsertRowid);
  });

  const snapshotId = tx();
  return {
    ok: true,
    id: snapshotId,
    clanTag,
    phase,
    memberCount,
    notAttackedCount,
    attackDelta,
  };
}

function getLatest(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  const row = clanTag
    ? db.prepare('SELECT * FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT 1').get(clanTag)
    : db.prepare('SELECT * FROM war_monitor_snapshots ORDER BY captured_at DESC, id DESC LIMIT 1').get();
  if (!row) return { ok: true, snapshot: null, members: [], notAttacked: [], alerts: [] };
  const tag = row.clan_tag;
  const rawObj = parseJson(row.raw_json, {});
  const membersFromTable = tag
    ? db.prepare('SELECT pos, name, attacks_left, stars_text, attacks_raw, updated_at FROM war_monitor_members WHERE clan_tag = ? ORDER BY pos ASC').all(tag)
    : [];
  const rawMembers = Array.isArray(rawObj.members) ? rawObj.members : [];
  const members = rawMembers.length >= membersFromTable.length ? rawMembers : membersFromTable;
  const alerts = tag
    ? db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT 20').all(tag)
    : db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts ORDER BY created_at DESC, id DESC LIMIT 20').all();
  return {
    ok: true,
    snapshot: {
      id: row.id,
      clanTag: row.clan_tag,
      ourClan: row.our_clan,
      oppClan: row.opp_clan,
      phase: row.phase,
      phaseRaw: row.phase_raw,
      remainingSec: row.remaining_sec,
      countdownRaw: row.countdown_raw,
      memberCount: row.member_count,
      notAttackedCount: row.not_attacked_count,
      alert: row.alert,
      capturedAt: row.captured_at,
      raw: rawObj,
    },
    members,
    notAttacked: members.filter((m) => m.attacks_left > 0),
    alerts,
  };
}

function listSnapshots(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  const limit = Math.max(1, Math.min(100, Number(data && data.limit) || 20));
  const rows = clanTag
    ? db.prepare('SELECT id, clan_tag, our_clan, opp_clan, phase, remaining_sec, member_count, not_attacked_count, alert, captured_at FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT ?').all(clanTag, limit)
    : db.prepare('SELECT id, clan_tag, our_clan, opp_clan, phase, remaining_sec, member_count, not_attacked_count, alert, captured_at FROM war_monitor_snapshots ORDER BY captured_at DESC, id DESC LIMIT ?').all(limit);
  return { ok: true, items: rows };
}

function listAlerts(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  const limit = Math.max(1, Math.min(100, Number(data && data.limit) || 30));
  const rows = clanTag
    ? db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT ?').all(clanTag, limit)
    : db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts ORDER BY created_at DESC, id DESC LIMIT ?').all(limit);
  return { ok: true, items: rows };
}

async function warMonitorService(ctx) {
  const { action, data = {} } = ctx;
  switch (action) {
    case 'health':
      return { ok: true, service: 'warMonitorService', tokenConfigured: !!config.warMonitorToken };
    case 'reportSnapshot':
      return reportSnapshot(data);
    case 'getLatest':
      return getLatest(ctx, data);
    case 'listSnapshots':
      return listSnapshots(ctx, data);
    case 'listAlerts':
      return listAlerts(ctx, data);
    default:
      return { ok: false, message: `未知 action: ${action}` };
  }
}

module.exports = { warMonitorService };
