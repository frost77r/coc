'use strict';
/**
 * 国服部落战只读监控上报与查询服务（供 AutoX.js 云手机 / 模拟器脚本调用）。
 *
 * - reportSnapshot：由脚本 POST /api/warMonitorService { action: 'reportSnapshot', token, ... }
 *   通过环境变量 WAR_MONITOR_TOKEN 做常量时间校验，不走微信用户 token。
 * - getLatest / listSnapshots / listAlerts：需微信小程序登录后查询。
 */
const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const tls = require('node:tls');
const { getDb, now, json, parseJson } = require('../db');
const config = require('../config');
const { ensureClanBadgeUrl } = require('../utils/clanBadgeComposer');
const ext = require('./warMonitorExtended');

const VALID_PHASES = new Set(['prep_day', 'battle_day', 'war_ended', 'not_in_war', 'unknown']);
const VALID_VISIBILITIES = new Set(['invite', 'public', 'private']);
const INVITE_ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str || ''), 'utf8').digest('hex');
}

function generateDeviceToken() {
  return 'fmd_' + crypto.randomBytes(24).toString('hex');
}

function generateInviteCode(db) {
  for (let tries = 0; tries < 20; tries++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) code += INVITE_ALPHA[bytes[i] % INVITE_ALPHA.length];
    const exists = db.prepare('SELECT 1 FROM war_monitor_clans WHERE invite_code = ?').get(code);
    if (!exists) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function normalizeAllowedClans(input) {
  if (typeof input === 'string') {
    input = input.split(/[\s,，;；]+/);
  }
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of input.slice(0, 30)) {
    const s = String(raw || '').trim();
    if (!s) continue;
    if (s === '*') return ['*'];
    const tag = normalizeTag(s);
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }
  return out;
}

function normalizeTag(tag) {
  const s = String(tag || '').trim().toUpperCase().replace(/\s+/g, '').replace(/O/g, '0');
  if (!s) return '';
  return s.startsWith('#') ? s : `#${s}`;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * 校验监控上报令牌：
 *   1. 优先兼容全局环境变量 WAR_MONITOR_TOKEN（超管模式，允许任意部落）
 *   2. 否则按 SHA-256 查 war_monitor_devices，校验设备启用状态、allowed_clans 白名单与跨租户部落归属隔离
 */
function authenticateMonitorToken(data, clanTag) {
  const rawToken = String((data && data.token) || '').trim();
  if (!rawToken) {
    const err = new Error('缺少监控上报令牌');
    err.status = 401;
    throw err;
  }
  const envToken = (config.warMonitorToken || '').trim();
  if (envToken && safeEqual(rawToken, envToken)) {
    return { mode: 'global', device: null, ownerOpenid: '' };
  }
  const db = getDb();
  const hash = sha256Hex(rawToken);
  const device = db.prepare('SELECT * FROM war_monitor_devices WHERE token_hash = ?').get(hash);
  if (!device) {
    const err = new Error('监控上报令牌无效');
    err.status = 401;
    throw err;
  }
  if (device.status !== 'enabled') {
    const err = new Error('该监控设备已被停用或吊销');
    err.status = 403;
    throw err;
  }
  const normTag = normalizeTag(clanTag);
  const allowed = parseJson(device.allowed_clans, []);
  if (normTag) {
    if (Array.isArray(allowed) && allowed.length > 0 && !allowed.includes('*') && !allowed.includes(normTag)) {
      const err = new Error(`该设备未授权上报部落 ${normTag}`);
      err.status = 403;
      throw err;
    }
    // 防止越权覆盖已归属其他管理员的部落
    const clanRow = db.prepare('SELECT owner_openid FROM war_monitor_clans WHERE clan_tag = ?').get(normTag);
    if (clanRow && clanRow.owner_openid && clanRow.owner_openid !== device.owner_openid) {
      const isAdminViewer = db.prepare('SELECT 1 FROM war_monitor_clan_viewers WHERE clan_tag = ? AND openid = ? AND role = ?')
        .get(normTag, device.owner_openid, 'admin');
      if (!isAdminViewer) {
        const err = new Error(`部落 ${normTag} 已归属其他管理员，当前设备无权覆盖`);
        err.status = 403;
        throw err;
      }
    }
  }
  return { mode: 'device', device, ownerOpenid: device.owner_openid };
}

function canViewClan(db, openid, clanTag) {
  const tag = normalizeTag(clanTag);
  if (!tag) return true;
  const clan = db.prepare('SELECT clan_tag, owner_openid, visibility FROM war_monitor_clans WHERE clan_tag = ?').get(tag);
  if (!clan) return true; // 尚未被任何管理员认领的历史/全局数据保持可读
  if (clan.visibility === 'public') return true;
  if (clan.owner_openid === openid) return true;
  const viewer = db.prepare('SELECT 1 FROM war_monitor_clan_viewers WHERE clan_tag = ? AND openid = ?').get(tag, openid);
  return !!viewer;
}

function requireMonitorToken(data) {
  return authenticateMonitorToken(data, '');
}

function requireLogin(ctx) {
  if (!ctx.openid) {
    const err = new Error('未登录或登录已过期');
    err.status = 401;
    throw err;
  }
}

function toOptionalNum(v, min = -Infinity, max = Infinity, round = false) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.max(min, Math.min(max, n));
  return round ? Math.round(clamped) : clamped;
}

function parseCountdownToSec(rawText, obj) {
  const s = String(rawText || '').trim();
  if (s) {
    let total = 0;
    let matched = false;
    const dM = s.match(/(\d+)\s*(?:天|日|d(?:ays?)?)/i);
    const hM = s.match(/(\d+)\s*(?:小时|时|h(?:ours?|r)?)/i);
    const mM = s.match(/(\d+)\s*(?:分钟|分|m(?:in(?:utes?)?)?)(?!s)/i);
    const sM = s.match(/(\d+)\s*(?:秒|s(?:ec(?:onds?)?)?)/i);
    if (dM) { total += Number(dM[1]) * 86400; matched = true; }
    if (hM) { total += Number(hM[1]) * 3600; matched = true; }
    if (mM) { total += Number(mM[1]) * 60; matched = true; }
    if (sM) { total += Number(sM[1]); matched = true; }
    if (!matched) {
      const colon3 = s.match(/(\d{1,2})\s*:\s*(\d{1,2})\s*:\s*(\d{1,2})/);
      const colon2 = s.match(/(\d{1,2})\s*:\s*(\d{1,2})/);
      if (colon3) {
        total = Number(colon3[1]) * 3600 + Number(colon3[2]) * 60 + Number(colon3[3]);
        matched = true;
      } else if (colon2) {
        total = Number(colon2[1]) * 60 + Number(colon2[2]);
        matched = true;
      }
    }
    if (matched) {
      return (total > 0 && total <= 25 * 3600) ? Math.round(total) : null;
    }
  }
  if (obj && typeof obj === 'object') {
    const d = toOptionalNum(obj.countdown_days, 0, 2, true);
    const h = toOptionalNum(obj.countdown_hours, 0, 24, true);
    const m = toOptionalNum(obj.countdown_minutes, 0, 59, true);
    const sec = toOptionalNum(obj.countdown_seconds, 0, 59, true);
    if (d !== null || h !== null || m !== null || sec !== null) {
      const total = (d || 0) * 86400 + (h || 0) * 3600 + (m || 0) * 60 + (sec || 0);
      if (total > 0 && total <= 25 * 3600) return total;
    }
    const fallback = toOptionalNum(obj.remaining_sec, 1, 25 * 3600, true);
    if (fallback !== null) return fallback;
  }
  return null;
}

function parseAttacksRatio(rawText) {
  const m = String(rawText || '').match(/(\d{1,3})\s*\/\s*(\d{1,3})/);
  if (!m) return { used: null, total: null };
  const used = Number(m[1]);
  const total = Number(m[2]);
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0 || total > 100 || used > total) {
    return { used: null, total: null };
  }
  return { used, total };
}

function inferPhaseFromRaw(phase, phaseRaw) {
  if (VALID_PHASES.has(phase) && phase !== 'unknown') return phase;
  const s = String(phaseRaw || '').trim();
  if (/准备/.test(s)) return 'prep_day';
  if (/战斗/.test(s)) return 'battle_day';
  if (/结束|胜利|失败|平局/.test(s)) return 'war_ended';
  return VALID_PHASES.has(phase) ? phase : 'unknown';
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
    const normAttacks = (arr) => {
      if (!Array.isArray(arr)) return [];
      return arr.slice(0, 2).map((a, idx) => ({
        order: Number(a && a.order) || (idx + 1),
        used: !!(a && (a.used === true || a.used === 'true' || a.used === 1)),
        defender_pos: Number.isInteger(Number(a && a.defender_pos)) && Number(a.defender_pos) > 0 ? Number(a.defender_pos) : null,
        defender_tag: normalizeTag(a && (a.defender_tag || a.defenderTag)),
        defender_name: String((a && a.defender_name) || '').trim().slice(0, 64),
        destruction: toOptionalNum(a && a.destruction, 0, 100, false),
        stars: toOptionalNum(a && a.stars, 0, 3, true),
        new_stars: toOptionalNum(a && (a.new_stars ?? a.newStars), 0, 3, true),
        duration: toOptionalNum(a && a.duration, 0, 600, true),
      }));
    };
    const atk1 = normStar(m.atk1_stars ?? m.atk1Stars);
    const atk2 = normStar(m.atk2_stars ?? m.atk2Stars);
    const attacks = normAttacks(m.attacks);
    const rawBest = m.best_opponent_attack || m.bestOpponentAttack || null;
    const bestOpp = rawBest && typeof rawBest === 'object'
      ? {
        stars: toOptionalNum(rawBest.stars, 0, 3, true) ?? 0,
        destruction: toOptionalNum(rawBest.destruction ?? rawBest.destructionPercentage, 0, 100, false) ?? 0,
      }
      : null;
    const th = toOptionalNum(m.th ?? m.townhallLevel ?? m.townHallLevel, 1, 25, true);
    out.push({
      pos,
      tag: normalizeTag(m.tag),
      name: String(m.name || '').trim().slice(0, 64),
      th,
      attacks_left: attacksLeft,
      atk1_stars: atk1,
      atk2_stars: atk2,
      total_stars: Math.max(0, Math.min(6, Number(m.total_stars) || ((atk1 || 0) + (atk2 || 0)))),
      best_opponent_attack: bestOpp,
      attacks,
      stars_text: String(m.stars_text || m.starsText || '').trim().slice(0, 16),
      attacks_raw: String(m.attacks_raw || m.attacksRaw || '').trim().slice(0, 128),
    });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

async function reportSnapshot(data) {
  const clanTag = normalizeTag(data.clan_tag || data.clanTag);
  const auth = authenticateMonitorToken(data, clanTag);
  const db = getDb();
  const ts = now();
  const phase = VALID_PHASES.has(data.phase) ? data.phase : 'unknown';
  const alert = String(data.alert || '').trim().slice(0, 64);
  const capturedAt = Number(data.captured_at || data.capturedAt) || ts;
  const rawSummary = data && data.summary && typeof data.summary === 'object' ? data.summary : {};
  const endEpoch = toOptionalNum(rawSummary.end_epoch ?? data.end_epoch, 1600000000, 2500000000, true);
  let remainingSec = toOptionalNum(data.remaining_sec, 0, 25 * 3600, true);
  if (remainingSec === null && endEpoch !== null && (phase === 'prep_day' || phase === 'battle_day')) {
    remainingSec = Math.max(0, endEpoch - Math.floor(capturedAt / 1000));
  }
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

  const ourClanLevel = toOptionalNum(rawSummary.our_clan_level, 1, 60, true);
  const oppClanLevel = toOptionalNum(rawSummary.opp_clan_level, 1, 60, true);
  const ourBadgeId = toOptionalNum(rawSummary.our_badge_id, 0, 0xffffffff, true);
  const oppBadgeId = toOptionalNum(rawSummary.opp_badge_id, 0, 0xffffffff, true);
  const summary = {
    team_size: toOptionalNum(rawSummary.team_size, 1, 50, true),
    attacks_per_member: toOptionalNum(rawSummary.attacks_per_member, 1, 2, true),
    end_epoch: endEpoch,
    our_clan_level: ourClanLevel,
    opp_clan_level: oppClanLevel,
    our_badge_id: ourBadgeId,
    opp_badge_id: oppBadgeId,
    our_badge_url: ensureClanBadgeUrl(ourBadgeId, ourClanLevel),
    opp_badge_url: ensureClanBadgeUrl(oppBadgeId, oppClanLevel),
    opp_clan_tag: normalizeTag(rawSummary.opp_clan_tag || data.opp_clan_tag),
    our_stars: toOptionalNum(rawSummary.our_stars, 0, 150, true),
    opp_stars: toOptionalNum(rawSummary.opp_stars, 0, 150, true),
    our_attacks_used: toOptionalNum(rawSummary.our_attacks_used, 0, 100, true),
    opp_attacks_used: toOptionalNum(rawSummary.opp_attacks_used, 0, 100, true),
    our_destruction: toOptionalNum(rawSummary.our_destruction, 0, 100, false),
    opp_destruction: toOptionalNum(rawSummary.opp_destruction, 0, 100, false),
  };
  const enemyMembers = sanitizeMembers(data.enemy_members || data.enemyMembers);

  const sanitizedRaw = {
    complete: data.complete !== false,
    source: String(data.source || '').trim().slice(0, 32),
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
    enemy_members: enemyMembers,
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

    // 设备心跳与多账号自动认领：若为独立设备令牌，更新在线心跳并自动归属该设备新探测到的未认领部落
    if (auth.mode === 'device' && auth.device) {
      db.prepare('UPDATE war_monitor_devices SET last_seen_at = ?, last_clan_tag = ?, updated_at = ? WHERE id = ?')
        .run(ts, clanTag || auth.device.last_clan_tag || '', ts, auth.device.id);
      if (clanTag) {
        const existingClan = db.prepare('SELECT clan_tag, clan_name FROM war_monitor_clans WHERE clan_tag = ?').get(clanTag);
        if (!existingClan) {
          const inviteCode = generateInviteCode(db);
          db.prepare(`
            INSERT INTO war_monitor_clans (clan_tag, clan_name, owner_openid, visibility, invite_code, custom_badge_url, created_at, updated_at)
            VALUES (?, ?, ?, 'invite', ?, '', ?, ?)
          `).run(clanTag, sanitizedRaw.our_clan || '', auth.ownerOpenid, inviteCode, ts, ts);
        } else if (sanitizedRaw.our_clan && existingClan.clan_name !== sanitizedRaw.our_clan) {
          db.prepare('UPDATE war_monitor_clans SET clan_name = ?, updated_at = ? WHERE clan_tag = ?')
            .run(sanitizedRaw.our_clan, ts, clanTag);
        }
      }
    } else if (clanTag && sanitizedRaw.our_clan) {
      db.prepare('UPDATE war_monitor_clans SET clan_name = ?, updated_at = ? WHERE clan_tag = ?')
        .run(sanitizedRaw.our_clan, ts, clanTag);
    }

    // 自动归档 battle_day / war_ended 到部落战长期归档表（零额外采集即可沉淀历史记录与成员出勤/三星率）
    ext.archiveWarSnapshotTx(db, {
      clanTag,
      phase,
      summary,
      ourClan: sanitizedRaw.our_clan,
      oppClan: sanitizedRaw.opp_clan,
      members,
      enemyMembers,
      capturedAt,
      ts,
    });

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
  if (clanTag && !canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落战况，请向首领获取 6 位邀请码加入');
    err.status = 403;
    throw err;
  }

  let targetRow = null;
  if (clanTag) {
    const rows = db.prepare('SELECT * FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT 15').all(clanTag);
    targetRow = rows.find((r) => parseJson(r.raw_json, {}).complete !== false) || rows[0] || null;
  } else {
    // 未指定 clanTag：优先找当前用户有权限查看的最近已完成快照，绝不越权返回其他人的私密/邀请制部落
    const recentRows = db.prepare('SELECT * FROM war_monitor_snapshots ORDER BY captured_at DESC, id DESC LIMIT 40').all();
    const visibleRows = recentRows.filter((r) => canViewClan(db, ctx.openid, r.clan_tag));
    targetRow = visibleRows.find((r) => parseJson(r.raw_json, {}).complete !== false) || visibleRows[0] || null;
  }
  if (!targetRow) return { ok: true, snapshot: null, members: [], enemyMembers: [], notAttacked: [], alerts: [] };

  const finalTag = targetRow.clan_tag;
  const finalRaw = parseJson(targetRow.raw_json, {});
  if (finalRaw && finalRaw.summary && typeof finalRaw.summary === 'object') {
    const sum = finalRaw.summary;
    if (sum.our_badge_id) {
      sum.our_badge_url = ensureClanBadgeUrl(sum.our_badge_id, sum.our_clan_level) || sum.our_badge_url || '';
    }
    if (sum.opp_badge_id) {
      sum.opp_badge_url = ensureClanBadgeUrl(sum.opp_badge_id, sum.opp_clan_level) || sum.opp_badge_url || '';
    }
  }
  const clanMetaRow = finalTag
    ? db.prepare('SELECT clan_tag, clan_name, owner_openid, visibility, custom_badge_url FROM war_monitor_clans WHERE clan_tag = ?').get(finalTag)
    : null;
  const membersFromTable = finalTag
    ? db.prepare('SELECT pos, name, attacks_left, stars_text, attacks_raw, updated_at FROM war_monitor_members WHERE clan_tag = ? ORDER BY pos ASC').all(finalTag)
    : [];
  const rawMembers = Array.isArray(finalRaw.members) ? finalRaw.members : [];
  const members = rawMembers.length >= membersFromTable.length ? rawMembers : membersFromTable;
  const enemyMembers = Array.isArray(finalRaw.enemy_members) ? finalRaw.enemy_members : [];
  const alerts = finalTag
    ? db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT 20').all(finalTag)
    : [];
  return {
    ok: true,
    snapshot: {
      id: targetRow.id,
      clanTag: targetRow.clan_tag,
      ourClan: targetRow.our_clan,
      oppClan: targetRow.opp_clan,
      phase: targetRow.phase,
      phaseRaw: targetRow.phase_raw,
      remainingSec: targetRow.remaining_sec,
      countdownRaw: targetRow.countdown_raw,
      memberCount: targetRow.member_count,
      notAttackedCount: targetRow.not_attacked_count,
      alert: targetRow.alert,
      capturedAt: targetRow.captured_at,
      raw: finalRaw,
    },
    clanMeta: clanMetaRow ? {
      clanTag: clanMetaRow.clan_tag,
      clanName: clanMetaRow.clan_name,
      visibility: clanMetaRow.visibility,
      customBadgeUrl: clanMetaRow.custom_badge_url || '',
      isOwner: clanMetaRow.owner_openid === ctx.openid,
    } : null,
    members,
    enemyMembers,
    notAttacked: members.filter((m) => m.attacks_left > 0),
    alerts,
  };
}

function listSnapshots(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (clanTag && !canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落历史快照');
    err.status = 403;
    throw err;
  }
  const limit = Math.max(1, Math.min(100, Number(data && data.limit) || 20));
  const rows = clanTag
    ? db.prepare('SELECT id, clan_tag, our_clan, opp_clan, phase, remaining_sec, member_count, not_attacked_count, alert, captured_at FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT ?').all(clanTag, limit)
    : db.prepare('SELECT id, clan_tag, our_clan, opp_clan, phase, remaining_sec, member_count, not_attacked_count, alert, captured_at FROM war_monitor_snapshots ORDER BY captured_at DESC, id DESC LIMIT ?').all(limit * 2)
      .filter((r) => canViewClan(db, ctx.openid, r.clan_tag)).slice(0, limit);
  return { ok: true, items: rows };
}

function listAlerts(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (clanTag && !canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落告警');
    err.status = 403;
    throw err;
  }
  const limit = Math.max(1, Math.min(100, Number(data && data.limit) || 30));
  const rows = clanTag
    ? db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT ?').all(clanTag, limit)
    : db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts ORDER BY created_at DESC, id DESC LIMIT ?').all(limit * 2)
      .filter((r) => canViewClan(db, ctx.openid, r.clan_tag)).slice(0, limit);
  return { ok: true, items: rows };
}

// ---- 多设备与多部落管理 API（微信小程序登录态） ----

function getClanLatestSummary(db, clanTag) {
  const rows = db.prepare('SELECT id, our_clan, opp_clan, phase, member_count, captured_at, raw_json FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT 10').all(clanTag);
  const row = rows.find((r) => parseJson(r.raw_json, {}).complete !== false) || rows[0];
  if (!row) return null;
  const raw = parseJson(row.raw_json, {});
  const sum = raw.summary || {};
  return {
    snapshotId: row.id,
    ourClan: row.our_clan || '',
    oppClan: row.opp_clan || '',
    phase: row.phase || 'unknown',
    ourStars: sum.our_stars ?? null,
    oppStars: sum.opp_stars ?? null,
    ourDestruction: sum.our_destruction ?? null,
    oppDestruction: sum.opp_destruction ?? null,
    ourBadgeUrl: (sum.our_badge_id ? ensureClanBadgeUrl(sum.our_badge_id, sum.our_clan_level) : '') || sum.our_badge_url || '',
    teamSize: sum.team_size || row.member_count || 0,
    capturedAt: row.captured_at,
  };
}

function listMyMonitorOverview(ctx) {
  requireLogin(ctx);
  const db = getDb();
  const deviceRows = db.prepare('SELECT id, name, token_prefix, allowed_clans, status, last_seen_at, last_clan_tag, created_at FROM war_monitor_devices WHERE owner_openid = ? ORDER BY created_at DESC, id DESC').all(ctx.openid);
  const devices = deviceRows.map((d) => ({
    id: d.id,
    name: d.name || `设备 #${d.id}`,
    tokenPrefix: d.token_prefix,
    allowedClans: parseJson(d.allowed_clans, []),
    status: d.status,
    lastSeenAt: d.last_seen_at,
    lastClanTag: d.last_clan_tag || '',
    createdAt: d.created_at,
  }));

  const ownedRows = db.prepare('SELECT * FROM war_monitor_clans WHERE owner_openid = ? ORDER BY updated_at DESC').all(ctx.openid);
  const myClans = ownedRows.map((c) => {
    const latest = getClanLatestSummary(db, c.clan_tag);
    const viewerCountRow = db.prepare('SELECT COUNT(*) AS cnt FROM war_monitor_clan_viewers WHERE clan_tag = ?').get(c.clan_tag);
    return {
      clanTag: c.clan_tag,
      clanName: c.clan_name || (latest && latest.ourClan) || c.clan_tag,
      visibility: c.visibility,
      inviteCode: c.invite_code,
      customBadgeUrl: c.custom_badge_url || '',
      viewerCount: viewerCountRow ? Number(viewerCountRow.cnt || 0) : 0,
      isOwner: true,
      latest,
    };
  });

  const joinedRows = db.prepare(`
    SELECT c.*, v.role, v.joined_at
    FROM war_monitor_clan_viewers v
    JOIN war_monitor_clans c ON c.clan_tag = v.clan_tag
    WHERE v.openid = ? AND c.owner_openid != ?
    ORDER BY v.joined_at DESC
  `).all(ctx.openid, ctx.openid);
  const joinedClans = joinedRows.map((c) => {
    const latest = getClanLatestSummary(db, c.clan_tag);
    return {
      clanTag: c.clan_tag,
      clanName: c.clan_name || (latest && latest.ourClan) || c.clan_tag,
      visibility: c.visibility,
      customBadgeUrl: c.custom_badge_url || '',
      role: c.role,
      isOwner: false,
      latest,
    };
  });

  // 列出全局旧令牌已上报但尚未被任何管理员认领的部落，方便一键认领
  const unclaimedRows = db.prepare(`
    SELECT s.clan_tag, MAX(s.captured_at) AS last_at
    FROM war_monitor_snapshots s
    LEFT JOIN war_monitor_clans c ON c.clan_tag = s.clan_tag
    WHERE s.clan_tag != '' AND c.clan_tag IS NULL
    GROUP BY s.clan_tag
    ORDER BY last_at DESC
    LIMIT 15
  `).all();
  const unclaimedClans = unclaimedRows.map((r) => {
    const latest = getClanLatestSummary(db, r.clan_tag);
    return {
      clanTag: r.clan_tag,
      clanName: (latest && latest.ourClan) || r.clan_tag,
      latest,
    };
  });

  return { ok: true, devices, myClans, joinedClans, unclaimedClans };
}

function createDevice(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM war_monitor_devices WHERE owner_openid = ?').get(ctx.openid);
  if (countRow && Number(countRow.cnt) >= 20) {
    const err = new Error('单个账号最多创建 20 台监控设备');
    err.status = 400;
    throw err;
  }
  const name = String((data && data.name) || '').trim().slice(0, 40) || '游游蜂云手机';
  const allowedClans = normalizeAllowedClans(data && (data.allowedClans ?? data.allowed_clans));
  const plainToken = generateDeviceToken();
  const tokenHash = sha256Hex(plainToken);
  const tokenPrefix = plainToken.slice(0, 12) + '...';
  const ts = now();
  const info = db.prepare(`
    INSERT INTO war_monitor_devices (owner_openid, name, token_hash, token_prefix, allowed_clans, status, last_seen_at, last_clan_tag, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'enabled', 0, '', ?, ?)
  `).run(ctx.openid, name, tokenHash, tokenPrefix, json(allowedClans, []), ts, ts);
  return {
    ok: true,
    device: {
      id: Number(info.lastInsertRowid),
      name,
      tokenPrefix,
      allowedClans,
      status: 'enabled',
      lastSeenAt: 0,
      lastClanTag: '',
      createdAt: ts,
    },
    token: plainToken, // 明文仅在创建时返回这一次
  };
}

function updateDevice(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const deviceId = Number(data && (data.deviceId || data.id));
  const row = db.prepare('SELECT * FROM war_monitor_devices WHERE id = ? AND owner_openid = ?').get(deviceId, ctx.openid);
  if (!row) {
    const err = new Error('设备不存在或无权操作');
    err.status = 404;
    throw err;
  }
  const name = data.name !== undefined ? (String(data.name).trim().slice(0, 40) || row.name) : row.name;
  const allowedClans = (data.allowedClans !== undefined || data.allowed_clans !== undefined)
    ? normalizeAllowedClans(data.allowedClans ?? data.allowed_clans)
    : parseJson(row.allowed_clans, []);
  const status = (data.status === 'enabled' || data.status === 'revoked') ? data.status : row.status;
  const ts = now();
  db.prepare('UPDATE war_monitor_devices SET name = ?, allowed_clans = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(name, json(allowedClans, []), status, ts, deviceId);
  return { ok: true, id: deviceId, name, allowedClans, status };
}

function rotateDeviceToken(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const deviceId = Number(data && (data.deviceId || data.id));
  const row = db.prepare('SELECT * FROM war_monitor_devices WHERE id = ? AND owner_openid = ?').get(deviceId, ctx.openid);
  if (!row) {
    const err = new Error('设备不存在或无权操作');
    err.status = 404;
    throw err;
  }
  const plainToken = generateDeviceToken();
  const tokenHash = sha256Hex(plainToken);
  const tokenPrefix = plainToken.slice(0, 12) + '...';
  const ts = now();
  db.prepare('UPDATE war_monitor_devices SET token_hash = ?, token_prefix = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(tokenHash, tokenPrefix, 'enabled', ts, deviceId);
  return { ok: true, id: deviceId, tokenPrefix, token: plainToken };
}

function deleteDevice(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const deviceId = Number(data && (data.deviceId || data.id));
  const info = db.prepare('DELETE FROM war_monitor_devices WHERE id = ? AND owner_openid = ?').run(deviceId, ctx.openid);
  if (!info.changes) {
    const err = new Error('设备不存在或无权操作');
    err.status = 404;
    throw err;
  }
  return { ok: true, id: deviceId };
}

function bindMonitorClan(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (!clanTag || clanTag.length < 4 || clanTag.length > 16) {
    const err = new Error('请输入有效的部落标签（如 #2QUC0000R）');
    err.status = 400;
    throw err;
  }
  const existing = db.prepare('SELECT * FROM war_monitor_clans WHERE clan_tag = ?').get(clanTag);
  if (existing && existing.owner_openid !== ctx.openid) {
    const err = new Error('该部落已被其他管理员绑定，请向首领获取邀请码加入查看');
    err.status = 409;
    throw err;
  }
  const visibility = VALID_VISIBILITIES.has(data && data.visibility) ? data.visibility : (existing ? existing.visibility : 'invite');
  const customBadgeUrl = data && data.customBadgeUrl !== undefined
    ? String(data.customBadgeUrl || '').trim().slice(0, 300)
    : (existing ? existing.custom_badge_url : '');
  const latestSnap = db.prepare('SELECT our_clan FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT 1').get(clanTag);
  const clanName = String((data && (data.clanName || data.clan_name)) || '').trim().slice(0, 64)
    || (existing && existing.clan_name)
    || (latestSnap && latestSnap.our_clan)
    || '';
  const ts = now();
  const inviteCode = (existing && existing.invite_code) ? existing.invite_code : generateInviteCode(db);
  if (existing) {
    db.prepare('UPDATE war_monitor_clans SET clan_name = ?, visibility = ?, custom_badge_url = ?, updated_at = ? WHERE clan_tag = ?')
      .run(clanName, visibility, customBadgeUrl, ts, clanTag);
  } else {
    db.prepare(`
      INSERT INTO war_monitor_clans (clan_tag, clan_name, owner_openid, visibility, invite_code, custom_badge_url, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(clanTag, clanName, ctx.openid, visibility, inviteCode, customBadgeUrl, ts, ts);
  }
  return { ok: true, clanTag, clanName, visibility, inviteCode, customBadgeUrl };
}

function updateMonitorClan(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  const row = db.prepare('SELECT * FROM war_monitor_clans WHERE clan_tag = ? AND owner_openid = ?').get(clanTag, ctx.openid);
  if (!row) {
    const err = new Error('部落不存在或无权管理');
    err.status = 404;
    throw err;
  }
  const clanName = data.clanName !== undefined ? String(data.clanName || '').trim().slice(0, 64) : row.clan_name;
  const visibility = VALID_VISIBILITIES.has(data.visibility) ? data.visibility : row.visibility;
  const customBadgeUrl = data.customBadgeUrl !== undefined ? String(data.customBadgeUrl || '').trim().slice(0, 300) : row.custom_badge_url;
  const inviteCode = data.resetInviteCode ? generateInviteCode(db) : row.invite_code;
  const ts = now();
  db.prepare('UPDATE war_monitor_clans SET clan_name = ?, visibility = ?, custom_badge_url = ?, invite_code = ?, updated_at = ? WHERE clan_tag = ?')
    .run(clanName, visibility, customBadgeUrl, inviteCode, ts, clanTag);
  return { ok: true, clanTag, clanName, visibility, inviteCode, customBadgeUrl };
}

function removeMonitorClan(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  const row = db.prepare('SELECT clan_tag FROM war_monitor_clans WHERE clan_tag = ? AND owner_openid = ?').get(clanTag, ctx.openid);
  if (!row) {
    const err = new Error('部落不存在或无权操作');
    err.status = 404;
    throw err;
  }
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM war_monitor_clan_viewers WHERE clan_tag = ?').run(clanTag);
    db.prepare('DELETE FROM war_monitor_clans WHERE clan_tag = ?').run(clanTag);
  });
  tx();
  return { ok: true, clanTag };
}

function joinClanByCode(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const code = String((data && (data.inviteCode || data.invite_code || data.code)) || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!code || code.length < 4) {
    const err = new Error('请输入有效的邀请码');
    err.status = 400;
    throw err;
  }
  const clan = db.prepare('SELECT * FROM war_monitor_clans WHERE invite_code = ?').get(code);
  if (!clan) {
    const err = new Error('邀请码无效或已重置');
    err.status = 404;
    throw err;
  }
  if (clan.visibility === 'private' && clan.owner_openid !== ctx.openid) {
    const err = new Error('该部落当前已设为仅管理员可见');
    err.status = 403;
    throw err;
  }
  const ts = now();
  if (clan.owner_openid !== ctx.openid) {
    db.prepare(`
      INSERT INTO war_monitor_clan_viewers (clan_tag, openid, role, joined_at)
      VALUES (?, ?, 'viewer', ?)
      ON CONFLICT(clan_tag, openid) DO UPDATE SET joined_at = excluded.joined_at
    `).run(clan.clan_tag, ctx.openid, ts);
  }
  return { ok: true, clanTag: clan.clan_tag, clanName: clan.clan_name || clan.clan_tag };
}

function leaveMonitorClan(ctx, data) {
  requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  db.prepare('DELETE FROM war_monitor_clan_viewers WHERE clan_tag = ? AND openid = ?').run(clanTag, ctx.openid);
  return { ok: true, clanTag };
}

function extractJsonBlock(rawText) {
  const s = String(rawText || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  try { return JSON.parse(candidate); } catch { /* fallback below */ }
  const arrStart = candidate.indexOf('[');
  const arrEnd = candidate.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd > arrStart) {
    try { return JSON.parse(candidate.slice(arrStart, arrEnd + 1)); } catch { /* ignore */ }
  }
  const objStart = candidate.indexOf('{');
  const objEnd = candidate.lastIndexOf('}');
  if (objStart !== -1 && objEnd > objStart) {
    try { return JSON.parse(candidate.slice(objStart, objEnd + 1)); } catch { /* ignore */ }
  }
  return null;
}

function normalizeImageDataUrl(img) {
  const s = String(img || '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) return s;
  return `data:image/jpeg;base64,${s}`;
}

function postJsonViaHttpProxy(apiUrl, bodyStr, headers, proxyUrl, timeoutMs) {
  return new Promise((resolve, reject) => {
    let target;
    let proxy;
    try {
      target = new URL(apiUrl);
      proxy = new URL(proxyUrl);
    } catch (e) {
      reject(new Error(`URL 或代理地址无效: ${e.message}`));
      return;
    }
    if (proxy.protocol !== 'http:' && proxy.protocol !== 'https:') {
      reject(new Error(`VLM_PROXY_URL 仅支持 http:// 或 https:// 代理，当前为 ${proxy.protocol}`));
      return;
    }
    let settled = false;
    let activeSocket = null;
    let activeReq = null;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        if (activeReq) activeReq.destroy();
        if (activeSocket) activeSocket.destroy();
        reject(err);
      } else {
        resolve(val);
      }
    };
    const timer = setTimeout(() => finish(new Error(`VLM 代理请求超时 (${timeoutMs}ms)`)), timeoutMs);

    const proxyAuth = (proxy.username || proxy.password)
      ? `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}`
      : '';
    const reqHeaders = Object.assign({}, headers, {
      'Content-Length': Buffer.byteLength(bodyStr),
      Connection: 'close',
    });

    const readResponse = (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const textBody = Buffer.concat(chunks).toString('utf8');
        const status = res.statusCode || 0;
        finish(null, {
          status,
          ok: status >= 200 && status < 300,
          text: async () => textBody,
          json: async () => JSON.parse(textBody),
        });
      });
      res.on('error', (e) => finish(e));
    };

    const proxyMod = proxy.protocol === 'https:' ? https : http;
    const proxyPort = Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80);

    if (target.protocol === 'http:') {
      if (proxyAuth) reqHeaders['Proxy-Authorization'] = proxyAuth;
      const req = proxyMod.request({
        hostname: proxy.hostname,
        port: proxyPort,
        method: 'POST',
        path: target.toString(),
        headers: reqHeaders,
      }, readResponse);
      activeReq = req;
      req.on('error', (e) => finish(e));
      req.write(bodyStr);
      req.end();
      return;
    }

    const targetPort = Number(target.port) || 443;
    const connectHeaders = { Host: `${target.hostname}:${targetPort}` };
    if (proxyAuth) connectHeaders['Proxy-Authorization'] = proxyAuth;
    const connectReq = proxyMod.request({
      hostname: proxy.hostname,
      port: proxyPort,
      method: 'CONNECT',
      path: `${target.hostname}:${targetPort}`,
      headers: connectHeaders,
    });
    activeReq = connectReq;
    connectReq.on('error', (e) => finish(new Error(`连接代理失败: ${e.message}`)));
    connectReq.on('connect', (res, socket) => {
      activeSocket = socket;
      if (res.statusCode !== 200) {
        finish(new Error(`代理 CONNECT 失败 HTTP ${res.statusCode}`));
        return;
      }
      socket.on('error', (e) => finish(e));
      const tlsSocket = tls.connect({ socket, servername: target.hostname });
      activeSocket = tlsSocket;
      tlsSocket.on('error', (e) => finish(e));
      const innerReq = https.request({
        hostname: target.hostname,
        port: targetPort,
        method: 'POST',
        path: `${target.pathname}${target.search}`,
        headers: reqHeaders,
        agent: false,
        createConnection: () => tlsSocket,
      }, readResponse);
      activeReq = innerReq;
      innerReq.on('error', (e) => finish(e));
      innerReq.write(bodyStr);
      innerReq.end();
    });
    connectReq.end();
  });
}

async function callVlm(imageInput, prompt) {
  if (!config.vlmApiKey) {
    const err = new Error('服务端未配置 VLM_API_KEY');
    err.status = 503;
    throw err;
  }
  const dataUrl = normalizeImageDataUrl(imageInput);
  if (!dataUrl) return null;

  const apiUrl = config.vlmApiUrl || 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
  const model = config.vlmModel || 'glm-4v-flash';
  const isResponsesApi = /\/responses\/?$/i.test(apiUrl);
  const payload = isResponsesApi
    ? {
      model,
      input: [{
        role: 'user',
        content: [
          { type: 'input_image', image_url: dataUrl },
          { type: 'input_text', text: prompt },
        ],
      }],
    }
    : {
      model,
      temperature: 0,
      messages: [{
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUrl } },
          { type: 'text', text: prompt },
        ],
      }],
    };

  let lastErr = null;
  const reqHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.vlmApiKey}`,
  };
  const bodyStr = JSON.stringify(payload);
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const resp = config.vlmProxyUrl
        ? await postJsonViaHttpProxy(apiUrl, bodyStr, reqHeaders, config.vlmProxyUrl, 45_000)
        : await fetch(apiUrl, {
          method: 'POST',
          headers: reqHeaders,
          body: bodyStr,
          signal: controller.signal,
        });
      if (resp.status === 429 || resp.status >= 500) {
        const errBody = await resp.text().catch(() => '');
        lastErr = new Error(`VLM HTTP ${resp.status}: ${errBody.slice(0, 160)}`);
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        throw lastErr;
      }
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`VLM 请求失败 HTTP ${resp.status}: ${errBody.slice(0, 200)}`);
      }
      const j = await resp.json();
      if (j && j.choices && j.choices[0] && j.choices[0].message) {
        return String(j.choices[0].message.content || '');
      }
      if (j && j.output_text) return String(j.output_text);
      if (j && Array.isArray(j.output)) {
        const parts = [];
        for (const o of j.output) {
          if (Array.isArray(o.content)) {
            for (const c of o.content) if (c && c.text) parts.push(c.text);
          }
        }
        return parts.join('\n');
      }
      return '';
    } catch (e) {
      lastErr = e;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw lastErr;
    } finally {
      clearTimeout(timer);
    }
  }
  return '';
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workers = [];
  const workerCount = Math.min(limit, items.length);
  for (let w = 0; w < workerCount; w++) {
    workers.push((async () => {
      while (nextIdx < items.length) {
        const i = nextIdx++;
        results[i] = await fn(items[i], i);
      }
    })());
  }
  await Promise.all(workers);
  return results;
}

function findMissingPositions(members, teamSize) {
  const n = Number(teamSize) || 0;
  if (n <= 0) return [];
  const present = new Set((members || []).map((m) => Number(m.pos)));
  const missing = [];
  for (let i = 1; i <= n; i++) {
    if (!present.has(i)) missing.push(i);
  }
  return missing;
}

const PROMPT_HOME_HEADER = [
  '这是部落冲突国服部落战主页顶部信息条截图。请原样抄录文字，不要自己做加减乘除换算！严格只输出一个JSON对象，不要markdown和多余文字。',
  '字段：',
  'our_clan(左侧我方部落名字符串), opp_clan(右侧敌方部落名字符串),',
  'phase_raw(中间最下面显示的阶段原文，如"准备日"或"战斗日"或"已结束"，无则空字符串),',
  'phase(只能是 prep_day / battle_day / war_ended / not_in_war / unknown 之一),',
  'countdown_raw(中间徽章正下方的倒计时原文，必须逐字抄录，例如"10小时 2分钟"或"45分钟 12秒"；不要把徽章上的部落等级数字当成时间；无则空字符串),',
  'countdown_days(倒计时中的天数整数，无则0), countdown_hours(小时数整数，无则0), countdown_minutes(分钟数整数，无则0), countdown_seconds(秒数整数，无则0),',
  'our_stars(左侧黄色进度条末尾的大号白字星数整数，准备日没有则返回null),',
  'opp_stars(右侧黄色进度条开头的大号白字星数整数，准备日没有则返回null),',
  'our_attacks_raw(左下角小双剑旁边的原文如"a/b"，没有则空字符串),',
  'opp_attacks_raw(右下角小双剑旁边的原文如"a/b"，没有则空字符串)。',
].join('');

const PROMPT_STATS_HEADER = [
  '这是部落冲突国服部落战红色统计横幅截图。请严格只输出一个JSON对象，不要markdown和多余文字。',
  '字段：',
  'our_clan(红横幅左侧我方部落名), opp_clan(红横幅右侧敌方部落名),',
  'our_stars(中间大号比分"左-右"的左边整数，不是徽章上的等级数字),',
  'opp_stars(中间大号比分"左-右"的右边整数，不是徽章上的等级数字),',
  'our_destruction(横幅下方"总摧毁率"左侧的百分数数值，不含%号),',
  'opp_destruction(横幅下方"总摧毁率"右侧的百分数数值，不含%号)。',
].join('');

const PROMPT_MEMBER_LIST = [
  '这是部落冲突国服部落战战队成员列表截图。请严格只输出JSON数组，不要markdown和多余文字。',
  '每项包含：',
  'pos(整数序号), name(玩家昵称，保留原始符号，严禁把左侧蓝色经验等级徽章里的数字拼到昵称前面), total_stars(右侧黄框内总星数整数0~6),',
  'attacks(长度固定为2的数组，依次对应第1次进攻、第2次进攻；每项包含：',
  'order(1或2), used(布尔，写着“未使用”为false，否则true),',
  'defender_pos(对手序号整数，未使用填null), defender_name(对手昵称，未使用填空字符串),',
  'destruction(摧毁率百分比数字如97或100，未使用填null), stars(亮白星数量整数0~3，未使用填null))。',
].join('');

const PROMPT_CLAN_TAG = '请从这张部落冲突部落详情截图中识别我方部落标签（以#开头的大写字母和数字，如#2L00R8JLC）。严格只输出标签本身，找不到输出空字符串。';

function normalizeVlmMember(item, phase) {
  if (!item || typeof item !== 'object') return null;
  const pos = Number(item.pos);
  if (!Number.isInteger(pos) || pos < 1 || pos > 50) return null;
  const isPrep = phase === 'prep_day';
  const isTrue = (v) => v === true || v === 'true' || v === 1;
  const totalStars = isPrep ? 0 : Math.max(0, Math.min(6, Number(item.total_stars) || 0));

  let attacks = [];
  if (!isPrep && Array.isArray(item.attacks)) {
    attacks = item.attacks.slice(0, 2).map((a, idx) => {
      let used = isTrue(a && a.used);
      const defenderPos = Number.isInteger(Number(a && a.defender_pos)) && Number(a.defender_pos) > 0 ? Number(a.defender_pos) : null;
      const defenderName = String((a && a.defender_name) || '').trim().slice(0, 64);
      const destruction = a && a.destruction !== null && a.destruction !== undefined && a.destruction !== '' && Number.isFinite(Number(a.destruction))
        ? Math.max(0, Math.min(100, Number(a.destruction)))
        : null;
      const stars = a && a.stars !== null && a.stars !== undefined && a.stars !== ''
        ? Math.max(0, Math.min(3, Number(a.stars) || 0))
        : null;
      // 过滤 VLM 幻觉：如果标记 used=true 但对手/摧毁率/星数全为空，按未使用处理
      if (used && !defenderPos && !defenderName && destruction === null && stars === null) {
        used = false;
      }
      return {
        order: Number(a && a.order) || (idx + 1),
        used,
        defender_pos: used ? defenderPos : null,
        defender_name: used ? defenderName : '',
        destruction: used ? destruction : null,
        stars: used ? stars : null,
      };
    });
  }
  const used1 = !isPrep && (attacks[0] ? attacks[0].used : (isTrue(item.atk1_used) || (!isTrue(item.atk1_used) && !isTrue(item.atk2_used) && totalStars > 0)));
  const used2 = !isPrep && (attacks[1] ? attacks[1].used : (isTrue(item.atk2_used) || totalStars > 3));
  const atk1Stars = attacks[0] ? attacks[0].stars : (used1 ? Math.min(3, totalStars) : null);
  const atk2Stars = attacks[1] ? attacks[1].stars : (used2 ? Math.max(0, totalStars - Math.min(3, totalStars)) : null);
  return {
    pos,
    name: String(item.name || '').trim().slice(0, 64),
    attacks_left: (used1 ? 0 : 1) + (used2 ? 0 : 1),
    atk1_stars: atk1Stars,
    atk2_stars: atk2Stars,
    total_stars: totalStars,
    attacks,
  };
}

async function parseListImageWithRetry(img) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await callVlm(img, PROMPT_MEMBER_LIST);
      const parsed = extractJsonBlock(raw);
      if (Array.isArray(parsed) && parsed.length >= 4) return parsed;
      if (attempt === 1) return Array.isArray(parsed) ? parsed : [];
    } catch {
      if (attempt === 1) return [];
    }
  }
  return [];
}

async function parseImages(data) {
  requireMonitorToken(data);
  const existingSnapshotId = Number(data.snapshotId || data.snapshot_id || 0);
  const side = data.side === 'enemy' ? 'enemy' : 'our';
  const finalize = data.finalize === undefined ? true : !!data.finalize;
  const homeImg = data.homeImage || data.home_image || '';
  const statsImg = data.statsImage || data.stats_image || '';
  const clanImg = data.clanImage || data.clan_image || '';
  const listImages = Array.isArray(data.listImages || data.list_images)
    ? (data.listImages || data.list_images).slice(0, 12)
    : [];

  // 分批追加模式：将后续批次的列表图解析结果合并进同一个 snapshotId（支持 our / enemy 双方）
  if (Number.isInteger(existingSnapshotId) && existingSnapshotId > 0) {
    const db = getDb();
    const row = db.prepare('SELECT * FROM war_monitor_snapshots WHERE id = ?').get(existingSnapshotId);
    if (!row) {
      const err = new Error(`找不到 snapshotId=${existingSnapshotId}`);
      err.status = 404;
      throw err;
    }
    authenticateMonitorToken(data, row.clan_tag);
    // 限制同时并发 2 路，避免触发智谱免费版 glm-4v-flash 429 并发限流丢整页
    const batchResults = await mapWithConcurrency(listImages.filter(Boolean), 2, parseListImageWithRetry);
    const rawObj = parseJson(row.raw_json, {});
    const targetKey = side === 'enemy' ? 'enemy_members' : 'members';
    const memberMap = new Map();
    for (const m of (Array.isArray(rawObj[targetKey]) ? rawObj[targetKey] : [])) {
      if (m && Number.isInteger(Number(m.pos))) memberMap.set(Number(m.pos), m);
    }
    let batchAdded = 0;
    for (const parsedList of batchResults) {
      for (const item of parsedList) {
        const norm = normalizeVlmMember(item, row.phase);
        if (!norm || memberMap.has(norm.pos)) continue;
        memberMap.set(norm.pos, norm);
        batchAdded++;
      }
    }
    const mergedMembers = sanitizeMembers(Array.from(memberMap.values()));
    rawObj[targetKey] = mergedMembers;
    const ourMembers = Array.isArray(rawObj.members) ? rawObj.members : [];
    const notAttacked = ourMembers.filter((m) => m.attacks_left > 0);
    const ts = now();
    const clanTag = normalizeTag(row.clan_tag || data.clan_tag || data.clanTag || '');
    rawObj.complete = finalize;
    rawObj.not_attacked = notAttacked;
    rawObj.member_count = ourMembers.length;
    rawObj.not_attacked_count = notAttacked.length;
    const tx = db.transaction(() => {
      db.prepare('UPDATE war_monitor_snapshots SET member_count = ?, not_attacked_count = ?, raw_json = ? WHERE id = ?')
        .run(ourMembers.length, notAttacked.length, json(rawObj, {}), existingSnapshotId);
      if (side === 'our' && clanTag && ourMembers.length) {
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
        for (const m of ourMembers) {
          upsert.run(clanTag, m.pos, m.name, m.attacks_left, m.stars_text || '', m.attacks_raw || '', ts);
        }
      }
    });
    tx();
    const teamSize = (rawObj.summary && rawObj.summary.team_size) || Math.max(ourMembers.length, Array.isArray(rawObj.enemy_members) ? rawObj.enemy_members.length : 0);
    return {
      ok: true,
      id: existingSnapshotId,
      complete: finalize,
      side,
      clanTag,
      phase: row.phase,
      batchAdded,
      memberCount: ourMembers.length,
      enemyMemberCount: Array.isArray(rawObj.enemy_members) ? rawObj.enemy_members.length : 0,
      notAttackedCount: notAttacked.length,
      missingOur: finalize ? findMissingPositions(ourMembers, teamSize) : undefined,
      missingEnemy: finalize ? findMissingPositions(rawObj.enemy_members, teamSize) : undefined,
    };
  }

  let header = {};
  const homeHeaderTask = homeImg
    ? callVlm(homeImg, PROMPT_HOME_HEADER).then((raw) => {
      const parsed = extractJsonBlock(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    }).catch(() => ({}))
    : Promise.resolve({});
  const statsHeaderTask = statsImg
    ? callVlm(statsImg, PROMPT_STATS_HEADER).then((raw) => {
      const parsed = extractJsonBlock(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    }).catch(() => ({}))
    : Promise.resolve({});

  const knownTag = normalizeTag(data.clan_tag || data.clanTag || '');
  const tagTask = (!knownTag && clanImg)
    ? callVlm(clanImg, PROMPT_CLAN_TAG).then((raw) => {
      const tm = String(raw || '').replace(/[Oo]/g, '0').match(/#[0-9A-Z]{5,12}/);
      return tm ? tm[0] : '';
    }).catch(() => '')
    : Promise.resolve('');

  // 首批最多 2 路并发（避免免费 VLM 429 限流）
  const [homeHeader, statsHeader] = await Promise.all([homeHeaderTask, statsHeaderTask]);
  const tagFromClanImg = await tagTask;
  const listResults = await mapWithConcurrency(listImages.filter(Boolean), 2, parseListImageWithRetry);
  // 星数合理性择优：主页进度条旁白字更清晰，优先选 >= used 且更大的合理值，避免红横幅误读成 1 或 3
  const pickStars = (a, b, used) => {
    const cands = [a, b].map((v) => (v === null || v === undefined ? null : Number(v)))
      .filter((v) => Number.isFinite(v) && v >= 0 && v <= 150);
    if (!cands.length) return null;
    if (Number.isFinite(used) && used >= 5) {
      const sane = cands.filter((v) => v >= used);
      if (sane.length) return sane[0];
    }
    return cands[0];
  };
  const ourRatio = parseAttacksRatio(homeHeader.our_attacks_raw);
  const oppRatio = parseAttacksRatio(homeHeader.opp_attacks_raw);
  const ourUsed = ourRatio.used ?? toOptionalNum(homeHeader.our_attacks_used, 0, 100, true);
  const oppUsed = oppRatio.used ?? toOptionalNum(homeHeader.opp_attacks_used, 0, 100, true);
  const totalAttacksFromRatio = ourRatio.total || oppRatio.total || null;
  const computedTeamSize = totalAttacksFromRatio && totalAttacksFromRatio % 2 === 0 && totalAttacksFromRatio >= 10 && totalAttacksFromRatio <= 100
    ? totalAttacksFromRatio / 2
    : toOptionalNum(homeHeader.team_size ?? statsHeader.team_size, 1, 50, true);
  const phaseRaw = String(homeHeader.phase_raw || '').trim().slice(0, 64);
  const countdownRaw = String(homeHeader.countdown_raw || '').trim().slice(0, 64);
  const resolvedPhase = inferPhaseFromRaw(homeHeader.phase, phaseRaw);
  const isPrep = resolvedPhase === 'prep_day';
  header = {
    our_clan: homeHeader.our_clan || statsHeader.our_clan || '',
    opp_clan: homeHeader.opp_clan || statsHeader.opp_clan || '',
    phase: resolvedPhase,
    phase_raw: phaseRaw,
    countdown_raw: countdownRaw,
    team_size: computedTeamSize,
    remaining_sec: parseCountdownToSec(countdownRaw, homeHeader),
    our_stars: isPrep ? 0 : pickStars(homeHeader.our_stars, statsHeader.our_stars, Number(ourUsed)),
    opp_stars: isPrep ? 0 : pickStars(homeHeader.opp_stars, statsHeader.opp_stars, Number(oppUsed)),
    our_attacks_used: isPrep ? 0 : ourUsed,
    opp_attacks_used: isPrep ? 0 : oppUsed,
    our_destruction: isPrep ? 0 : (toOptionalNum(statsHeader.our_destruction, 0, 100, false) ?? toOptionalNum(homeHeader.our_destruction, 0, 100, false)),
    opp_destruction: isPrep ? 0 : (toOptionalNum(statsHeader.opp_destruction, 0, 100, false) ?? toOptionalNum(homeHeader.opp_destruction, 0, 100, false)),
    clan_tag: homeHeader.clan_tag || statsHeader.clan_tag || '',
  };

  let clanTag = knownTag || normalizeTag(header.clan_tag || '') || tagFromClanImg;

  const memberMap = new Map();
  for (const parsedList of listResults) {
    for (const item of parsedList) {
      const norm = normalizeVlmMember(item, header.phase);
      if (!norm || memberMap.has(norm.pos)) continue;
      memberMap.set(norm.pos, norm);
    }
  }

  const members = Array.from(memberMap.values()).sort((a, b) => a.pos - b.pos);
  const remainingSec = header.remaining_sec;

  return reportSnapshot({
    token: data.token,
    complete: finalize,
    captured_at: data.captured_at || now(),
    clan_tag: clanTag,
    our_clan: header.our_clan || data.our_clan || '',
    opp_clan: header.opp_clan || data.opp_clan || '',
    phase: header.phase || data.phase || 'unknown',
    phase_raw: header.phase_raw || '',
    remaining_sec: remainingSec,
    countdown_raw: header.countdown_raw || '',
    summary: {
      team_size: header.team_size ?? null,
      our_stars: header.our_stars ?? null,
      opp_stars: header.opp_stars ?? null,
      our_attacks_used: header.our_attacks_used ?? null,
      opp_attacks_used: header.opp_attacks_used ?? null,
      our_destruction: header.our_destruction ?? null,
      opp_destruction: header.opp_destruction ?? null,
    },
    member_count: members.length,
    not_attacked_count: members.filter((m) => m.attacks_left > 0).length,
    members,
  });
}

async function warMonitorService(ctx) {
  const { action, data = {} } = ctx;
  switch (action) {
    case 'health':
      return {
        ok: true,
        service: 'warMonitorService',
        tokenConfigured: !!config.warMonitorToken,
        vlmConfigured: !!config.vlmApiKey,
        vlmModel: config.vlmModel,
        vlmProxyConfigured: !!config.vlmProxyUrl,
      };
    case 'reportSnapshot':
      return reportSnapshot(data);
    case 'parseImages':
      return parseImages(data);
    case 'getLatest':
      return getLatest(ctx, data);
    case 'listSnapshots':
      return listSnapshots(ctx, data);
    case 'listAlerts':
      return listAlerts(ctx, data);
    case 'listMyMonitorOverview':
      return listMyMonitorOverview(ctx);
    case 'createDevice':
      return createDevice(ctx, data);
    case 'updateDevice':
      return updateDevice(ctx, data);
    case 'rotateDeviceToken':
      return rotateDeviceToken(ctx, data);
    case 'deleteDevice':
      return deleteDevice(ctx, data);
    case 'bindMonitorClan':
      return bindMonitorClan(ctx, data);
    case 'updateMonitorClan':
      return updateMonitorClan(ctx, data);
    case 'removeMonitorClan':
      return removeMonitorClan(ctx, data);
    case 'joinClanByCode':
      return joinClanByCode(ctx, data);
    case 'leaveMonitorClan':
      return leaveMonitorClan(ctx, data);
    case 'reportClanRoster':
      return ext.reportClanRoster(data, { authenticateMonitorToken, generateInviteCode });
    case 'reportWarLog':
      return ext.reportWarLog(data, { authenticateMonitorToken, generateInviteCode });
    case 'reportCwlSeason':
      return ext.reportCwlSeason(data, { authenticateMonitorToken, generateInviteCode });
    case 'reportCapitalRaid':
      return ext.reportCapitalRaid(data, { authenticateMonitorToken, generateInviteCode });
    case 'reportRankings':
      return ext.reportRankings(data, { authenticateMonitorToken, generateInviteCode });
    case 'getClanBundle':
      return ext.getClanBundle(ctx, data, { requireLogin, canViewClan });
    case 'getWarArchive':
      return ext.getWarArchive(ctx, data, { requireLogin, canViewClan });
    case 'getCwlSeason':
      return ext.getCwlSeason(ctx, data, { requireLogin, canViewClan });
    case 'getCapitalRaid':
      return ext.getCapitalRaid(ctx, data, { requireLogin, canViewClan });
    case 'getRankings':
      return ext.getRankings(data);
    default:
      return { ok: false, message: `未知 action: ${action}` };
  }
}

module.exports = { warMonitorService };
