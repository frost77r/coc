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
    const normAttacks = (arr) => {
      if (!Array.isArray(arr)) return [];
      return arr.slice(0, 2).map((a, idx) => ({
        order: Number(a && a.order) || (idx + 1),
        used: !!(a && (a.used === true || a.used === 'true' || a.used === 1)),
        defender_pos: Number.isInteger(Number(a && a.defender_pos)) && Number(a.defender_pos) > 0 ? Number(a.defender_pos) : null,
        defender_name: String((a && a.defender_name) || '').trim().slice(0, 64),
        destruction: Number.isFinite(Number(a && a.destruction)) ? Math.max(0, Math.min(100, Number(a.destruction))) : null,
        stars: a && a.stars !== null && a.stars !== undefined && a.stars !== '' ? Math.max(0, Math.min(3, Number(a.stars) || 0)) : null,
      }));
    };
    const atk1 = normStar(m.atk1_stars ?? m.atk1Stars);
    const atk2 = normStar(m.atk2_stars ?? m.atk2Stars);
    const attacks = normAttacks(m.attacks);
    out.push({
      pos,
      name: String(m.name || '').trim().slice(0, 64),
      attacks_left: attacksLeft,
      atk1_stars: atk1,
      atk2_stars: atk2,
      total_stars: Math.max(0, Math.min(6, Number(m.total_stars) || ((atk1 || 0) + (atk2 || 0)))),
      attacks,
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
    team_size: Number.isFinite(Number(rawSummary.team_size)) && Number(rawSummary.team_size) > 0 ? Math.round(Number(rawSummary.team_size)) : null,
    our_stars: Number.isFinite(Number(rawSummary.our_stars)) ? Number(rawSummary.our_stars) : null,
    opp_stars: Number.isFinite(Number(rawSummary.opp_stars)) ? Number(rawSummary.opp_stars) : null,
    our_attacks_used: Number.isFinite(Number(rawSummary.our_attacks_used)) ? Math.round(Number(rawSummary.our_attacks_used)) : null,
    opp_attacks_used: Number.isFinite(Number(rawSummary.opp_attacks_used)) ? Math.round(Number(rawSummary.opp_attacks_used)) : null,
    our_destruction: Number.isFinite(Number(rawSummary.our_destruction)) ? Number(rawSummary.our_destruction) : null,
    opp_destruction: Number.isFinite(Number(rawSummary.opp_destruction)) ? Number(rawSummary.opp_destruction) : null,
  };
  const enemyMembers = sanitizeMembers(data.enemy_members || data.enemyMembers);

  const sanitizedRaw = {
    complete: data.complete !== false,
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
  // 若传了 clanTag 按该部落查；优先返回已完成（complete !== false）的快照，避免前端渲染半成品批次
  let targetRow = row;
  if (rawObj.complete === false) {
    const fallbackRows = clanTag
      ? db.prepare('SELECT * FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT 15').all(clanTag)
      : db.prepare('SELECT * FROM war_monitor_snapshots ORDER BY captured_at DESC, id DESC LIMIT 15').all();
    const completed = fallbackRows.find((r) => {
      const parsed = parseJson(r.raw_json, {});
      return parsed.complete !== false;
    });
    if (completed) targetRow = completed;
  }
  const finalTag = targetRow.clan_tag;
  const finalRaw = parseJson(targetRow.raw_json, {});
  const membersFromTable = finalTag
    ? db.prepare('SELECT pos, name, attacks_left, stars_text, attacks_raw, updated_at FROM war_monitor_members WHERE clan_tag = ? ORDER BY pos ASC').all(finalTag)
    : [];
  const rawMembers = Array.isArray(finalRaw.members) ? finalRaw.members : [];
  const members = rawMembers.length >= membersFromTable.length ? rawMembers : membersFromTable;
  const enemyMembers = Array.isArray(finalRaw.enemy_members) ? finalRaw.enemy_members : [];
  const alerts = finalTag
    ? db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT 20').all(finalTag)
    : db.prepare('SELECT id, clan_tag, alert_type, message, created_at FROM war_monitor_alerts ORDER BY created_at DESC, id DESC LIMIT 20').all();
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
  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.vlmApiKey}`,
        },
        body: JSON.stringify(payload),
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

const PROMPT_WAR_HEADER = [
  '这是部落冲突国服部落战主页/结算/统计截图。请严格只输出一个JSON对象，不要markdown和多余文字。',
  '字段：',
  'our_clan(我方部落名字符串), opp_clan(敌方部落名字符串),',
  'phase(只能是 prep_day / battle_day / war_ended / not_in_war / unknown 之一),',
  'team_size(参战人数，如左下21/70则总人数=35，否则null),',
  'our_stars(我方总星数整数，如中间大号黄字55-105的左边55或左侧黄条末尾的55，注意不是1或3),',
  'opp_stars(敌方总星数整数，如中间大号黄字55-105的右边105或右侧黄条开头的105，注意不是1或3),',
  'our_attacks_used(我方已出刀数整数如21或null), opp_attacks_used(敌方已出刀数整数如47或null),',
  'our_destruction(我方总摧毁率小数如53.26或null), opp_destruction(敌方总摧毁率小数如100.00或null),',
  'remaining_sec(倒计时换算秒数，如2小时39分钟=9540，无则null),',
  'clan_tag(以#开头的我方部落标签或空字符串)。',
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
    ? callVlm(homeImg, PROMPT_WAR_HEADER).then((raw) => {
      const parsed = extractJsonBlock(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    }).catch(() => ({}))
    : Promise.resolve({});
  const statsHeaderTask = statsImg
    ? callVlm(statsImg, PROMPT_WAR_HEADER).then((raw) => {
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
  const ourUsed = homeHeader.our_attacks_used ?? statsHeader.our_attacks_used ?? null;
  const oppUsed = homeHeader.opp_attacks_used ?? statsHeader.opp_attacks_used ?? null;
  header = {
    our_clan: homeHeader.our_clan || statsHeader.our_clan || '',
    opp_clan: homeHeader.opp_clan || statsHeader.opp_clan || '',
    phase: homeHeader.phase && homeHeader.phase !== 'unknown' ? homeHeader.phase : (statsHeader.phase || 'unknown'),
    team_size: homeHeader.team_size ?? statsHeader.team_size ?? null,
    remaining_sec: homeHeader.remaining_sec ?? statsHeader.remaining_sec ?? null,
    our_stars: pickStars(homeHeader.our_stars, statsHeader.our_stars, Number(ourUsed)),
    opp_stars: pickStars(homeHeader.opp_stars, statsHeader.opp_stars, Number(oppUsed)),
    our_attacks_used: ourUsed,
    opp_attacks_used: oppUsed,
    our_destruction: statsHeader.our_destruction ?? homeHeader.our_destruction ?? null,
    opp_destruction: statsHeader.opp_destruction ?? homeHeader.opp_destruction ?? null,
    clan_tag: statsHeader.clan_tag || homeHeader.clan_tag || '',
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
  const remainingSec = Number.isFinite(Number(header.remaining_sec)) && Number(header.remaining_sec) > 0 && Number(header.remaining_sec) <= 25 * 3600
    ? Math.round(Number(header.remaining_sec))
    : null;

  return reportSnapshot({
    token: data.token,
    complete: finalize,
    captured_at: data.captured_at || now(),
    clan_tag: clanTag,
    our_clan: header.our_clan || data.our_clan || '',
    opp_clan: header.opp_clan || data.opp_clan || '',
    phase: header.phase || data.phase || 'unknown',
    remaining_sec: remainingSec,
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
    default:
      return { ok: false, message: `未知 action: ${action}` };
  }
}

module.exports = { warMonitorService };
