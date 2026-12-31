'use strict';
/**
 * 国服只读监控第一梯队扩展与国服排行榜模块：
 *   1. 部落战自动归档 + 成员长期战绩/三星率/出勤率统计
 *   2. 部落详情与 50 人成员名单（含捐兵/收兵/职位/活跃度 + 入退部自动对比）
 *   3. 部落战历史记录（War Log）
 *   4. CWL 部落对战联赛 7 轮完整数据
 *   5. 部落都城突袭周末（Raid Weekend）
 *   6. 国服 Top200 排行榜（部落/玩家/建筑部落/建筑玩家/都城，全小程序公开可读）
 */
const { getDb, now, json, parseJson } = require('../db');
const { ensureClanBadgeUrl } = require('../utils/clanBadgeComposer');

const VALID_RANKING_BOARDS = new Set(['clan', 'player', 'builderClan', 'builderPlayer', 'capital']);
const VALID_ROLES = new Set(['leader', 'coLeader', 'admin', 'member']);
const WAR_LEAGUE_NAMES = [
  '',
  'Bronze League III', 'Bronze League II', 'Bronze League I',
  'Silver League III', 'Silver League II', 'Silver League I',
  'Gold League III', 'Gold League II', 'Gold League I',
  'Crystal League III', 'Crystal League II', 'Crystal League I',
  'Master League III', 'Master League II', 'Master League I',
  'Champion League III', 'Champion League II', 'Champion League I',
];

const LEAGUE_TIERS = [
  { id: 105000036, name: 'Legend League I', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/s5Y12RDRg7tgznd2RwU9kgLbedC5Not4peiHfOaWfJo.png' },
  { id: 105000035, name: 'Legend League II', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/2fQPjjBJCXzHdYY8Eul4DQUBB232Bhiw5KPv6TOLMgQ.png' },
  { id: 105000034, name: 'Legend League III', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/BvEu_UE53UzADvTRiU9AdyOrlvb1RqvBmMau_uX6xm0.png' },
  { id: 105000033, name: 'Electro League 33', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/VFqkaQimExWtSmIf9PC8WEpj4Vd58oLjPWyZqfVb5VE.png' },
  { id: 105000032, name: 'Electro League 32', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/iX8uNhG6jBcQATWFS8a0gtidGy9O1PRYtXZZMTtUK3U.png' },
  { id: 105000031, name: 'Electro League 31', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/qVORiRguZ-xMq8L0g7rE1-rZuiA-lKlI8VKuMndRy4w.png' },
  { id: 105000030, name: 'Dragon League 30', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/g7m9aF8YoYj9b0olPsyT4eUIxyYEmkqr53wYxWmzpE4.png' },
  { id: 105000029, name: 'Dragon League 29', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/DIMeRH3N4lrNObA3zAmk_eUin8nvNeLR89qYznnA--s.png' },
  { id: 105000028, name: 'Dragon League 28', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/YCZ7O_3_c8eCBYvX-92qiWeLc6Md6eNJ5A8O-2vUg7I.png' },
  { id: 105000027, name: 'Titan League 27', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/1AhObOl55grQIWnGmn1J9qMWq5pmRA3aBObfYkQEjko.png' },
  { id: 105000026, name: 'Titan League 26', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/yIfqSgrhiYRcuMbAPCoeCj1FTmfylCLxnrAljEZc8K0.png' },
  { id: 105000025, name: 'Titan League 25', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/JLqVXdNkAGjD_yqMRDgu9KK-hDrulNPjsKU4EugHqX8.png' },
  { id: 105000024, name: 'P.E.K.K.A League 24', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/vxV7LI0votsz0_n-8lW-Lag96D5HwKsEgEk_7247zC4.png' },
  { id: 105000023, name: 'P.E.K.K.A League 23', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/0eDMQmsiZ0gs8xzViGfVETnYjwzgELTKwYhH3izevT4.png' },
  { id: 105000022, name: 'P.E.K.K.A League 22', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/iTWXPUUFQy0uEb7NDpMTyzGMFOJvlC4SLAqlHYgC8do.png' },
  { id: 105000021, name: 'Golem League 21', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/WkqDvnK0CXI-Nc0TNTKG_fSuzRYoLRC54HFOdMCxVTI.png' },
  { id: 105000020, name: 'Golem League 20', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/uizNRh8glQZuAbLdCa-EQSf3oJnge3nqoXHjtQ6O8pw.png' },
  { id: 105000019, name: 'Golem League 19', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/yS8XBv_a_SNtCpcofsWMFaojRNwO504Py7HyDCBCjYU.png' },
  { id: 105000018, name: 'Witch League 18', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/GeLamlTvRYNnZp5lEW64pyaORN30rCdrxTjU7oJoTN8.png' },
  { id: 105000017, name: 'Witch League 17', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/3mEMvpajLceJ3EKu7u_JIh_cOEsT7wyh701zum9hqCY.png' },
  { id: 105000016, name: 'Witch League 16', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/a3zg3PSqri2WrWD8tGzKs0hJ5OrND1Rx1SJ45f5O0gE.png' },
  { id: 105000015, name: 'Valkyrie League 15', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/vT-0ssHYx5zJbBbbjB5NHPXnlHk76MDxJmG7iKmghc4.png' },
  { id: 105000014, name: 'Valkyrie League 14', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/7AbbZbiV6whmfa6CZtqt6Ml4NgFH1B-UqCxc59ziqfk.png' },
  { id: 105000013, name: 'Valkyrie League 13', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/6BwmbzkNm6p2unZonTauFQ_683uNl4NYtoOXJmEs78c.png' },
  { id: 105000012, name: 'Wizard League 12', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/A_ZoGbh1g8wYRWygsQ_wMgbVz8GXvvfavKwlSx8C8PQ.png' },
  { id: 105000011, name: 'Wizard League 11', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/XazuJHG2wjBq39KEA4g4hh1nKJQwVO0fRoVDPHvWwAY.png' },
  { id: 105000010, name: 'Wizard League 10', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/3kJYaYpDwKF8AEkwRLkm-947_t2mAhpEQcZJYulPPIA.png' },
  { id: 105000009, name: 'Archer League 9', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/ieEdz9Mqbo7g9iJfXwTnIh7Iwz-37aPEmWma1ENEwXE.png' },
  { id: 105000008, name: 'Archer League 8', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/lzneKpnJ_ADL1Xb1rceH7-svqRN1UaLnI7ldd8BbyxI.png' },
  { id: 105000007, name: 'Archer League 7', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/x1c7byHQmOHQVKGxAn1sqOW2XOCzTYW-e6OKjq-FBco.png' },
  { id: 105000006, name: 'Barbarian League 6', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/pQHVG1p0IboE8Ggp0U1YR7U8dWhVn4YSS1zSPH61F0I.png' },
  { id: 105000005, name: 'Barbarian League 5', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/7Alm6gwA1lYoRn5m8vrXAfbTKIK2fFU7OxfYhYwWJYM.png' },
  { id: 105000004, name: 'Barbarian League 4', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/CoTrW7nhyiNIDCI4WHUK-0BuhOxibwd_tfASdtmMWFE.png' },
  { id: 105000003, name: 'Skeleton League 3', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/YMnWU25Xs2SvtAkVS2WDDbcUQY-PTfCK9OSvCKJnwJU.png' },
  { id: 105000002, name: 'Skeleton League 2', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/YMnWU25Xs2SvtAkVS2WDDbcUQY-PTfCK9OSvCKJnwJU.png' },
  { id: 105000001, name: 'Skeleton League 1', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/YMnWU25Xs2SvtAkVS2WDDbcUQY-PTfCK9OSvCKJnwJU.png' },
  { id: 105000000, name: 'Unranked', icon: 'https://api-assets.clashofclans.com/leaguetiers/125/yyYo5DUFeFBZvmMEQh0ZxvG-1sUOZ_S3kDMB7RllXX0.png' },
];

const LEAGUE_TIER_BY_ID = new Map();
for (const lt of LEAGUE_TIERS) {
  LEAGUE_TIER_BY_ID.set(lt.id, lt);
  LEAGUE_TIER_BY_ID.set(lt.id - 105000000, lt);
}

function getLeagueTierById(rawId) {
  if (rawId === null || rawId === undefined || rawId === '') return undefined;
  const n = Number(rawId);
  if (!Number.isFinite(n) || n < 0) return undefined;
  const found = LEAGUE_TIER_BY_ID.get(Math.round(n));
  if (!found) return undefined;
  return {
    id: found.id,
    name: found.name,
    iconUrls: {
      small: found.icon,
      large: found.icon,
    },
  };
}

function normalizeTag(tag) {
  const s = String(tag || '').trim().toUpperCase().replace(/\s+/g, '').replace(/O/g, '0');
  if (!s) return '';
  return s.startsWith('#') ? s : `#${s}`;
}

function toNum(v, min, max, isInt) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  let val = isInt ? Math.round(n) : Math.round(n * 100) / 100;
  if (min !== undefined && val < min) val = min;
  if (max !== undefined && val > max) val = max;
  return val;
}

function epochToCocIso(epochSec) {
  const sec = Number(epochSec);
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const d = new Date(sec * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}.000Z`;
}

function computeWarResult(phase, ourStars, oppStars, ourDest, oppDest) {
  if (phase !== 'war_ended') return '';
  const os = Number(ourStars) || 0;
  const es = Number(oppStars) || 0;
  if (os > es) return 'win';
  if (os < es) return 'lose';
  const od = Number(ourDest) || 0;
  const ed = Number(oppDest) || 0;
  if (od > ed) return 'win';
  if (od < ed) return 'lose';
  return 'tie';
}

function ensureClanBadgeUrlsObj(badgeId, clanLevel, existingUrls, fallbackUrl) {
  const composed = badgeId ? ensureClanBadgeUrl(badgeId, clanLevel) : '';
  const url = composed || fallbackUrl || (existingUrls && (existingUrls.small || existingUrls.medium || existingUrls.large)) || '';
  if (!url) return existingUrls || undefined;
  return { small: url, medium: url, large: url };
}

/**
 * 在 reportSnapshot 的事务中调用：将 battle_day / war_ended 自动归档到 war_monitor_war_archive。
 * 同一场部落战按 (clan_tag, war_key) 幂等覆盖更新，自动保留最完整成员名单与最终比分。
 */
function archiveWarSnapshotTx(db, params) {
  const { clanTag, phase, summary, ourClan, oppClan, members, enemyMembers, capturedAt, ts } = params || {};
  if (!clanTag || (phase !== 'battle_day' && phase !== 'war_ended')) return;
  const endEpoch = summary && summary.end_epoch ? Number(summary.end_epoch) : null;
  const dateKey = new Date(Number(capturedAt) || ts).toISOString().slice(0, 10);
  const warKey = endEpoch ? `ep_${endEpoch}` : `day_${dateKey}_${String(oppClan || 'unknown').slice(0, 24)}`;

  const existing = db.prepare('SELECT id, phase, members_json, enemy_members_json FROM war_monitor_war_archive WHERE clan_tag = ? AND war_key = ?').get(clanTag, warKey);
  const finalMembers = Array.isArray(members) && members.length > 0
    ? members
    : (existing ? parseJson(existing.members_json, []) : []);
  const finalEnemyMembers = Array.isArray(enemyMembers) && enemyMembers.length > 0
    ? enemyMembers
    : (existing ? parseJson(existing.enemy_members_json, []) : []);
  const finalPhase = (existing && existing.phase === 'war_ended') ? 'war_ended' : phase;
  const ourStars = Number(summary && summary.our_stars) || 0;
  const oppStars = Number(summary && summary.opp_stars) || 0;
  const ourDest = Number(summary && summary.our_destruction) || 0;
  const oppDest = Number(summary && summary.opp_destruction) || 0;
  const result = computeWarResult(finalPhase, ourStars, oppStars, ourDest, oppDest);

  db.prepare(`
    INSERT INTO war_monitor_war_archive (
      clan_tag, war_key, end_epoch, phase, result, team_size, attacks_per_member,
      our_clan, our_clan_level, our_badge_id, our_stars, our_destruction, our_attacks_used,
      opp_clan, opp_clan_tag, opp_clan_level, opp_badge_id, opp_stars, opp_destruction, opp_attacks_used,
      members_json, enemy_members_json, captured_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(clan_tag, war_key) DO UPDATE SET
      end_epoch = COALESCE(excluded.end_epoch, war_monitor_war_archive.end_epoch),
      phase = excluded.phase,
      result = CASE WHEN excluded.result != '' THEN excluded.result ELSE war_monitor_war_archive.result END,
      team_size = CASE WHEN excluded.team_size > 0 THEN excluded.team_size ELSE war_monitor_war_archive.team_size END,
      attacks_per_member = excluded.attacks_per_member,
      our_clan = CASE WHEN excluded.our_clan != '' THEN excluded.our_clan ELSE war_monitor_war_archive.our_clan END,
      our_clan_level = CASE WHEN excluded.our_clan_level > 0 THEN excluded.our_clan_level ELSE war_monitor_war_archive.our_clan_level END,
      our_badge_id = CASE WHEN excluded.our_badge_id > 0 THEN excluded.our_badge_id ELSE war_monitor_war_archive.our_badge_id END,
      our_stars = excluded.our_stars,
      our_destruction = excluded.our_destruction,
      our_attacks_used = excluded.our_attacks_used,
      opp_clan = CASE WHEN excluded.opp_clan != '' THEN excluded.opp_clan ELSE war_monitor_war_archive.opp_clan END,
      opp_clan_tag = CASE WHEN excluded.opp_clan_tag != '' THEN excluded.opp_clan_tag ELSE war_monitor_war_archive.opp_clan_tag END,
      opp_clan_level = CASE WHEN excluded.opp_clan_level > 0 THEN excluded.opp_clan_level ELSE war_monitor_war_archive.opp_clan_level END,
      opp_badge_id = CASE WHEN excluded.opp_badge_id > 0 THEN excluded.opp_badge_id ELSE war_monitor_war_archive.opp_badge_id END,
      opp_stars = excluded.opp_stars,
      opp_destruction = excluded.opp_destruction,
      opp_attacks_used = excluded.opp_attacks_used,
      members_json = excluded.members_json,
      enemy_members_json = excluded.enemy_members_json,
      captured_at = excluded.captured_at,
      updated_at = excluded.updated_at
  `).run(
    clanTag,
    warKey,
    endEpoch,
    finalPhase,
    result,
    Number(summary && summary.team_size) || finalMembers.length || 0,
    Number(summary && summary.attacks_per_member) || 2,
    String(ourClan || '').slice(0, 64),
    Number(summary && summary.our_clan_level) || 0,
    Number(summary && summary.our_badge_id) || 0,
    ourStars,
    ourDest,
    Number(summary && summary.our_attacks_used) || 0,
    String(oppClan || '').slice(0, 64),
    normalizeTag(summary && summary.opp_clan_tag),
    Number(summary && summary.opp_clan_level) || 0,
    Number(summary && summary.opp_badge_id) || 0,
    oppStars,
    oppDest,
    Number(summary && summary.opp_attacks_used) || 0,
    json(finalMembers, []),
    json(finalEnemyMembers, []),
    Number(capturedAt) || ts,
    ts
  );
}

/**
 * 统计近 N 场归档部落战的个人长期出勤率、场均星数、三星率、漏刀次数。
 */
function computeMemberWarStats(archiveRows) {
  const byPlayer = new Map();
  for (const row of archiveRows || []) {
    const members = parseJson(row.members_json, []);
    if (!Array.isArray(members) || !members.length) continue;
    const perMember = Math.max(1, Math.min(2, Number(row.attacks_per_member) || 2));
    for (const m of members) {
      const tag = normalizeTag(m.tag);
      const name = String(m.name || '').trim();
      const key = tag || name;
      if (!key) continue;
      let acc = byPlayer.get(key);
      if (!acc) {
        acc = {
          tag,
          name: name || tag,
          th: 0,
          wars: 0,
          attacksUsed: 0,
          attacksPossible: 0,
          missedAttacks: 0,
          totalStars: 0,
          threeStars: 0,
          destSum: 0,
          destCount: 0,
        };
        byPlayer.set(key, acc);
      }
      if (name) acc.name = name;
      const th = Number(m.th || m.townhallLevel || m.townHallLevel || 0);
      if (th > acc.th) acc.th = th;
      acc.wars += 1;
      acc.attacksPossible += perMember;

      const attacks = Array.isArray(m.attacks) ? m.attacks.filter((a) => a && a.used !== false) : [];
      const used = attacks.length > 0 ? attacks.length : Math.max(0, perMember - (Number(m.attacks_left) || 0));
      acc.attacksUsed += Math.min(perMember, used);
      acc.missedAttacks += Math.max(0, perMember - used);

      if (attacks.length > 0) {
        for (const a of attacks) {
          const st = Math.max(0, Math.min(3, Number(a.stars) || 0));
          acc.totalStars += st;
          if (st === 3) acc.threeStars += 1;
          if (a.destruction !== null && a.destruction !== undefined && Number.isFinite(Number(a.destruction))) {
            acc.destSum += Number(a.destruction);
            acc.destCount += 1;
          }
        }
      } else if (used > 0) {
        const ts = Math.max(0, Math.min(6, Number(m.total_stars) || 0));
        acc.totalStars += ts;
        if (m.atk1_stars === 3) acc.threeStars += 1;
        if (m.atk2_stars === 3) acc.threeStars += 1;
      }
    }
  }

  const list = Array.from(byPlayer.values()).map((a) => {
    const attendanceRate = a.attacksPossible > 0 ? Math.round((a.attacksUsed / a.attacksPossible) * 100) : 0;
    const avgStars = a.attacksUsed > 0 ? Number((a.totalStars / a.attacksUsed).toFixed(2)) : 0;
    const threeStarRate = a.attacksUsed > 0 ? Math.round((a.threeStars / a.attacksUsed) * 100) : 0;
    const avgDestruction = a.destCount > 0 ? Number((a.destSum / a.destCount).toFixed(1)) : 0;
    return {
      ...a,
      attendanceRate,
      avgStars,
      threeStarRate,
      avgDestruction,
    };
  });

  list.sort((a, b) => (
    b.avgStars - a.avgStars
    || b.threeStars - a.threeStars
    || b.totalStars - a.totalStars
    || b.attendanceRate - a.attendanceRate
  ));
  return list;
}

function touchDeviceAndClanTx(db, auth, clanTag, clanName, ts, generateInviteCode) {
  if (!clanTag) return;
  if (auth && auth.mode === 'device' && auth.device) {
    db.prepare('UPDATE war_monitor_devices SET last_seen_at = ?, last_clan_tag = ?, updated_at = ? WHERE id = ?')
      .run(ts, clanTag, ts, auth.device.id);
    const existing = db.prepare('SELECT clan_tag, clan_name FROM war_monitor_clans WHERE clan_tag = ?').get(clanTag);
    if (!existing) {
      const code = generateInviteCode(db);
      db.prepare(`
        INSERT INTO war_monitor_clans (clan_tag, clan_name, owner_openid, visibility, invite_code, custom_badge_url, created_at, updated_at)
        VALUES (?, ?, ?, 'invite', ?, '', ?, ?)
      `).run(clanTag, clanName || '', auth.ownerOpenid, code, ts, ts);
    } else if (clanName && existing.clan_name !== clanName) {
      db.prepare('UPDATE war_monitor_clans SET clan_name = ?, updated_at = ? WHERE clan_tag = ?').run(clanName, ts, clanTag);
    }
  } else if (clanName) {
    db.prepare('UPDATE war_monitor_clans SET clan_name = ?, updated_at = ? WHERE clan_tag = ?').run(clanName, ts, clanTag);
  }
}

// ---- 1. 上报部落详情与 50 人成员名单（自动对比入退部与职位变动） ----

function sanitizeRosterMember(m, idx) {
  if (!m || typeof m !== 'object') return null;
  const tag = normalizeTag(m.tag);
  const name = String(m.name || '').trim().slice(0, 64);
  if (!tag && !name) return null;
  const rawRole = String(m.role || 'member').trim();
  const role = VALID_ROLES.has(rawRole) ? rawRole : 'member';
  const trophies = toNum(m.trophies, 0, 20000, true) || 0;
  const leagueTierId = toNum(m.leagueTierId ?? m.league_tier_id, 0, 105000036, true);
  return {
    tag: tag || `#M${idx + 1}`,
    name: name || tag,
    role,
    expLevel: toNum(m.expLevel ?? m.exp_level, 1, 500, true) || 0,
    townHallLevel: toNum(m.townHallLevel ?? m.townhallLevel ?? m.th, 1, 25, true) || 0,
    trophies,
    builderBaseTrophies: toNum(m.builderBaseTrophies ?? m.builder_base_trophies, 0, 20000, true) || 0,
    clanRank: toNum(m.clanRank ?? m.clan_rank, 1, 50, true) || (idx + 1),
    previousClanRank: toNum(m.previousClanRank ?? m.previous_clan_rank, 1, 50, true) || (idx + 1),
    donations: toNum(m.donations, 0, 500000, true) || 0,
    donationsReceived: toNum(m.donationsReceived ?? m.donations_received, 0, 500000, true) || 0,
    leagueTierId: leagueTierId !== null ? leagueTierId : undefined,
    league: m.league && typeof m.league === 'object' ? m.league : undefined,
    leagueTier: (m.leagueTier && typeof m.leagueTier === 'object') ? m.leagueTier : getLeagueTierById(leagueTierId),
  };
}

function reportClanRoster(data, deps) {
  const rawClan = (data && data.clan && typeof data.clan === 'object') ? data.clan : data;
  const clanTag = normalizeTag(rawClan.clan_tag || rawClan.clanTag || rawClan.tag || data.clan_tag || data.clanTag);
  if (!clanTag) {
    const err = new Error('缺少部落标签 clanTag');
    err.status = 400;
    throw err;
  }
  const auth = deps.authenticateMonitorToken(data, clanTag);
  const db = getDb();
  const ts = now();
  const capturedAt = Number(data.captured_at || data.capturedAt) || ts;

  const clanName = String(rawClan.name || rawClan.clan_name || rawClan.clanName || '').trim().slice(0, 64);
  const clanLevel = toNum(rawClan.clanLevel ?? rawClan.clan_level, 1, 60, true) || 1;
  const badgeId = toNum(rawClan.badgeId ?? rawClan.badge_id, 0, 0xffffffff, true) || 0;
  const badgeUrl = ensureClanBadgeUrl(badgeId, clanLevel) || String(rawClan.badgeUrl || '').trim().slice(0, 300);

  const rawMembers = Array.isArray(data.members)
    ? data.members
    : (Array.isArray(rawClan.memberList) ? rawClan.memberList : []);
  const members = [];
  for (let i = 0; i < Math.min(rawMembers.length, 50); i++) {
    const item = sanitizeRosterMember(rawMembers[i], i);
    if (item) members.push(item);
  }

  const capitalHallLevel = toNum(
    rawClan.capitalHallLevel ?? rawClan.capital_hall_level ?? (rawClan.clanCapital && rawClan.clanCapital.capitalHallLevel),
    0, 20, true
  ) || 0;

  const clanObj = {
    tag: clanTag,
    name: clanName || clanTag,
    type: String(rawClan.type || 'inviteOnly'),
    description: String(rawClan.description || '').trim().slice(0, 500),
    location: rawClan.location || { name: 'China', countryCode: 'CN' },
    isWarLogPublic: rawClan.isWarLogPublic !== false,
    warFrequency: String(rawClan.warFrequency || rawClan.war_frequency || 'always'),
    clanLevel,
    badgeId,
    badgeUrls: ensureClanBadgeUrlsObj(badgeId, clanLevel, rawClan.badgeUrls, badgeUrl),
    clanPoints: toNum(rawClan.clanPoints ?? rawClan.clan_points, 0, 200000, true) || 0,
    clanBuilderBasePoints: toNum(rawClan.clanBuilderBasePoints ?? rawClan.clan_builder_base_points, 0, 200000, true) || 0,
    clanCapitalPoints: toNum(rawClan.clanCapitalPoints ?? rawClan.clan_capital_points, 0, 200000, true) || 0,
    requiredTrophies: toNum(rawClan.requiredTrophies ?? rawClan.required_trophies, 0, 10000, true) || 0,
    requiredTownhallLevel: toNum(rawClan.requiredTownhallLevel ?? rawClan.required_th, 0, 25, true) || 0,
    warWinStreak: toNum(rawClan.warWinStreak ?? rawClan.war_win_streak, 0, 2000, true) || 0,
    warWins: toNum(rawClan.warWins ?? rawClan.war_wins, 0, 10000, true) || 0,
    warTies: toNum(rawClan.warTies ?? rawClan.war_ties, 0, 10000, true) || 0,
    warLosses: toNum(rawClan.warLosses ?? rawClan.war_losses, 0, 10000, true) || 0,
    warLeague: rawClan.warLeague || (
      Number(rawClan.warLeagueId) >= 1 && Number(rawClan.warLeagueId) <= 18
        ? { id: 48000000 + Number(rawClan.warLeagueId), name: WAR_LEAGUE_NAMES[Number(rawClan.warLeagueId)] }
        : undefined
    ),
    capitalLeague: rawClan.capitalLeague || undefined,
    clanCapital: capitalHallLevel > 0 ? { capitalHallLevel } : (rawClan.clanCapital || undefined),
    members: toNum(rawClan.members, 0, 50, true) || members.length,
  };

  let eventCount = 0;
  const tx = db.transaction(() => {
    const prevRow = db.prepare('SELECT members_json FROM war_monitor_clan_rosters WHERE clan_tag = ?').get(clanTag);
    if (prevRow && members.length > 0) {
      const prevMembers = parseJson(prevRow.members_json, []);
      if (Array.isArray(prevMembers) && prevMembers.length > 0) {
        const prevMap = new Map(prevMembers.map((m) => [m.tag || m.name, m]));
        const nextMap = new Map(members.map((m) => [m.tag || m.name, m]));
        const insEvt = db.prepare(`
          INSERT INTO war_monitor_roster_events (clan_tag, event_type, player_tag, player_name, detail_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `);
        for (const [k, m] of nextMap) {
          const old = prevMap.get(k);
          if (!old) {
            insEvt.run(clanTag, 'join', m.tag, m.name, json({ role: m.role, th: m.townHallLevel, trophies: m.trophies }), ts);
            eventCount++;
          } else if (old.role && m.role && old.role !== m.role) {
            insEvt.run(clanTag, 'role', m.tag, m.name, json({ from: old.role, to: m.role }), ts);
            eventCount++;
          }
        }
        for (const [k, old] of prevMap) {
          if (!nextMap.has(k)) {
            insEvt.run(clanTag, 'leave', old.tag, old.name, json({ role: old.role, th: old.townHallLevel, donations: old.donations }), ts);
            eventCount++;
          }
        }
        if (eventCount > 0) {
          db.prepare(`
            DELETE FROM war_monitor_roster_events
            WHERE clan_tag = ? AND id NOT IN (
              SELECT id FROM war_monitor_roster_events WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT 200
            )
          `).run(clanTag, clanTag);
        }
      }
    }

    db.prepare(`
      INSERT INTO war_monitor_clan_rosters (
        clan_tag, clan_name, clan_level, badge_id, badge_url, description,
        clan_points, clan_builder_base_points, clan_capital_points,
        war_wins, war_win_streak, members_count, capital_hall_level,
        clan_json, members_json, captured_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(clan_tag) DO UPDATE SET
        clan_name = excluded.clan_name,
        clan_level = excluded.clan_level,
        badge_id = CASE WHEN excluded.badge_id > 0 THEN excluded.badge_id ELSE war_monitor_clan_rosters.badge_id END,
        badge_url = CASE WHEN excluded.badge_url != '' THEN excluded.badge_url ELSE war_monitor_clan_rosters.badge_url END,
        description = excluded.description,
        clan_points = excluded.clan_points,
        clan_builder_base_points = excluded.clan_builder_base_points,
        clan_capital_points = excluded.clan_capital_points,
        war_wins = excluded.war_wins,
        war_win_streak = excluded.war_win_streak,
        members_count = excluded.members_count,
        capital_hall_level = excluded.capital_hall_level,
        clan_json = excluded.clan_json,
        members_json = CASE WHEN excluded.members_count > 0 THEN excluded.members_json ELSE war_monitor_clan_rosters.members_json END,
        captured_at = excluded.captured_at,
        updated_at = excluded.updated_at
    `).run(
      clanTag, clanObj.name, clanLevel, badgeId, badgeUrl, clanObj.description,
      clanObj.clanPoints, clanObj.clanBuilderBasePoints, clanObj.clanCapitalPoints,
      clanObj.warWins, clanObj.warWinStreak, members.length, capitalHallLevel,
      json(clanObj, {}), json(members, []), capturedAt, ts
    );

    touchDeviceAndClanTx(db, auth, clanTag, clanObj.name, ts, deps.generateInviteCode);
  });
  tx();
  return { ok: true, clanTag, memberCount: members.length, badgeUrl, eventCount };
}

// ---- 2. 上报游戏内「部落对战日志（War Log）」 ----

function reportWarLog(data, deps) {
  const clanTag = normalizeTag(data && (data.clan_tag || data.clanTag));
  if (!clanTag) {
    const err = new Error('缺少部落标签 clanTag');
    err.status = 400;
    throw err;
  }
  const auth = deps.authenticateMonitorToken(data, clanTag);
  const items = Array.isArray(data.items) ? data.items : (Array.isArray(data.warLog) ? data.warLog : []);
  const db = getDb();
  const ts = now();
  let saved = 0;

  const tx = db.transaction(() => {
    const stmt = db.prepare(`
      INSERT INTO war_monitor_war_log (
        clan_tag, end_time, result, team_size, attacks_per_member,
        opp_tag, opp_name, opp_badge_id, opp_level,
        our_stars, opp_stars, our_destruction, opp_destruction, raw_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(clan_tag, end_time, opp_name) DO UPDATE SET
        result = excluded.result,
        team_size = excluded.team_size,
        opp_tag = CASE WHEN excluded.opp_tag != '' THEN excluded.opp_tag ELSE war_monitor_war_log.opp_tag END,
        opp_badge_id = CASE WHEN excluded.opp_badge_id > 0 THEN excluded.opp_badge_id ELSE war_monitor_war_log.opp_badge_id END,
        opp_level = CASE WHEN excluded.opp_level > 0 THEN excluded.opp_level ELSE war_monitor_war_log.opp_level END,
        our_stars = excluded.our_stars,
        opp_stars = excluded.opp_stars,
        our_destruction = excluded.our_destruction,
        opp_destruction = excluded.opp_destruction,
        raw_json = excluded.raw_json,
        updated_at = excluded.updated_at
    `);
    for (const raw of items.slice(0, 60)) {
      if (!raw || typeof raw !== 'object') continue;
      const endTime = String(raw.endTime || raw.end_time || (raw.endEpoch ? epochToCocIso(raw.endEpoch) : '')).trim();
      const opp = raw.opponent && typeof raw.opponent === 'object' ? raw.opponent : {};
      const clan = raw.clan && typeof raw.clan === 'object' ? raw.clan : {};
      const oppName = String(opp.name || raw.opp_name || raw.oppName || '').trim().slice(0, 64);
      if (!endTime || !oppName) continue;
      const ourStars = toNum(clan.stars ?? raw.our_stars ?? raw.ourStars, 0, 150, true) || 0;
      const oppStars = toNum(opp.stars ?? raw.opp_stars ?? raw.oppStars, 0, 150, true) || 0;
      const ourDest = toNum(clan.destructionPercentage ?? raw.our_destruction ?? raw.ourDestruction, 0, 100, false) || 0;
      const oppDest = toNum(opp.destructionPercentage ?? raw.opp_destruction ?? raw.oppDestruction, 0, 100, false) || 0;
      const resRaw = String(raw.result || '').toLowerCase();
      const result = (resRaw === 'win' || resRaw === 'lose' || resRaw === 'lost' || resRaw === 'tie')
        ? (resRaw === 'lost' ? 'lose' : resRaw)
        : computeWarResult('war_ended', ourStars, oppStars, ourDest, oppDest);
      const oppBadgeId = toNum(opp.badgeId ?? raw.opp_badge_id, 0, 0xffffffff, true) || 0;
      const oppLevel = toNum(opp.clanLevel ?? raw.opp_level, 1, 60, true) || 0;
      if (oppBadgeId) ensureClanBadgeUrl(oppBadgeId, oppLevel || 1);
      stmt.run(
        clanTag,
        endTime.slice(0, 32),
        result,
        toNum(raw.teamSize ?? raw.team_size, 5, 50, true) || 0,
        toNum(raw.attacksPerMember ?? raw.attacks_per_member, 1, 2, true) || 2,
        normalizeTag(opp.tag || raw.opp_tag),
        oppName,
        oppBadgeId,
        oppLevel,
        ourStars,
        oppStars,
        ourDest,
        oppDest,
        json(raw, {}),
        ts
      );
      saved++;
    }
    touchDeviceAndClanTx(db, auth, clanTag, String(data.clan_name || data.clanName || '').trim(), ts, deps.generateInviteCode);
  });
  tx();
  return { ok: true, clanTag, saved };
}

// ---- 3. 上报 CWL 部落对战联赛 7 轮完整数据 ----

function reportCwlSeason(data, deps) {
  const clanTag = normalizeTag(data && (data.clan_tag || data.clanTag));
  if (!clanTag) {
    const err = new Error('缺少部落标签 clanTag');
    err.status = 400;
    throw err;
  }
  const auth = deps.authenticateMonitorToken(data, clanTag);
  const group = (data && data.group && typeof data.group === 'object') ? { ...data.group } : null;
  if (!group) {
    const err = new Error('缺少联赛分组数据 group');
    err.status = 400;
    throw err;
  }
  const nowDate = new Date();
  const defaultSeason = `${nowDate.getUTCFullYear()}-${String(nowDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const season = String(data.season || group.season || defaultSeason).trim().slice(0, 16);
  group.season = season;
  const state = String(data.state || group.state || 'inWar').trim().slice(0, 24);
  group.state = state;

  if (Array.isArray(group.clans)) {
    group.clans = group.clans.map((c) => {
      if (!c || typeof c !== 'object') return c;
      const badgeId = toNum(c.badgeId ?? c.badge_id, 0, 0xffffffff, true) || 0;
      const lvl = toNum(c.clanLevel ?? c.clan_level, 1, 60, true) || 1;
      return {
        ...c,
        tag: normalizeTag(c.tag),
        clanLevel: lvl,
        badgeUrls: ensureClanBadgeUrlsObj(badgeId, lvl, c.badgeUrls, ''),
      };
    });
  }

  let warsByTag = {};
  if (data.warsByTag && typeof data.warsByTag === 'object') {
    warsByTag = data.warsByTag;
  } else if (Array.isArray(data.wars)) {
    for (const w of data.wars) {
      if (w && w.warTag) warsByTag[w.warTag] = w;
    }
  }

  const db = getDb();
  const ts = now();
  const capturedAt = Number(data.captured_at || data.capturedAt) || ts;

  const tx = db.transaction(() => {
    const existing = db.prepare('SELECT wars_json FROM war_monitor_cwl_seasons WHERE clan_tag = ? AND season = ?').get(clanTag, season);
    const mergedWars = Object.assign({}, existing ? parseJson(existing.wars_json, {}) : {}, warsByTag);
    db.prepare(`
      INSERT INTO war_monitor_cwl_seasons (clan_tag, season, state, group_json, wars_json, captured_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(clan_tag, season) DO UPDATE SET
        state = excluded.state,
        group_json = excluded.group_json,
        wars_json = excluded.wars_json,
        captured_at = excluded.captured_at,
        updated_at = excluded.updated_at
    `).run(clanTag, season, state, json(group, {}), json(mergedWars, {}), capturedAt, ts);

    const myClan = Array.isArray(group.clans) ? group.clans.find((c) => c && c.tag === clanTag) : null;
    touchDeviceAndClanTx(db, auth, clanTag, (myClan && myClan.name) || '', ts, deps.generateInviteCode);
  });
  tx();
  return { ok: true, clanTag, season, state, warCount: Object.keys(warsByTag).length };
}

// ---- 4. 上报部落都城突袭周末（Raid Weekend） ----

function reportCapitalRaid(data, deps) {
  const clanTag = normalizeTag(data && (data.clan_tag || data.clanTag));
  if (!clanTag) {
    const err = new Error('缺少部落标签 clanTag');
    err.status = 400;
    throw err;
  }
  const auth = deps.authenticateMonitorToken(data, clanTag);
  const rawList = Array.isArray(data.items)
    ? data.items
    : (data.season && typeof data.season === 'object' ? [data.season] : [data]);

  const db = getDb();
  const ts = now();
  const capturedAt = Number(data.captured_at || data.capturedAt) || ts;
  let saved = 0;

  const tx = db.transaction(() => {
    const stmt = db.prepare(`
      INSERT INTO war_monitor_raid_seasons (
        clan_tag, season_key, state, start_time, end_time,
        capital_total_loot, raids_completed, total_attacks, enemy_districts_destroyed,
        offensive_reward, defensive_reward, members_json, raw_json, captured_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(clan_tag, season_key) DO UPDATE SET
        state = excluded.state,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        capital_total_loot = excluded.capital_total_loot,
        raids_completed = excluded.raids_completed,
        total_attacks = excluded.total_attacks,
        enemy_districts_destroyed = excluded.enemy_districts_destroyed,
        offensive_reward = excluded.offensive_reward,
        defensive_reward = excluded.defensive_reward,
        members_json = excluded.members_json,
        raw_json = excluded.raw_json,
        captured_at = excluded.captured_at,
        updated_at = excluded.updated_at
    `);
    for (const raw of rawList.slice(0, 12)) {
      if (!raw || typeof raw !== 'object') continue;
      const startTime = String(raw.startTime || raw.start_time || (raw.startEpoch ? epochToCocIso(raw.startEpoch) : '')).trim();
      const endTime = String(raw.endTime || raw.end_time || (raw.endEpoch ? epochToCocIso(raw.endEpoch) : '')).trim();
      const seasonKey = String(raw.seasonKey || raw.season_key || startTime || `wk_${new Date(capturedAt).toISOString().slice(0, 10)}`).slice(0, 32);
      const members = (Array.isArray(raw.members) ? raw.members : []).slice(0, 60).map((m, idx) => ({
        tag: normalizeTag(m.tag) || `#R${idx + 1}`,
        name: String(m.name || '').trim().slice(0, 64) || `成员${idx + 1}`,
        attacks: toNum(m.attacks, 0, 10, true) || 0,
        attackLimit: toNum(m.attackLimit ?? m.attack_limit, 1, 10, true) || 5,
        bonusAttackLimit: toNum(m.bonusAttackLimit ?? m.bonus_attack_limit, 0, 5, true) || 1,
        capitalResourcesLooted: toNum(m.capitalResourcesLooted ?? m.loot ?? m.capital_resources_looted, 0, 500000, true) || 0,
      })).sort((a, b) => b.capitalResourcesLooted - a.capitalResourcesLooted);

      const calcLoot = members.reduce((s, m) => s + m.capitalResourcesLooted, 0);
      const calcAttacks = members.reduce((s, m) => s + m.attacks, 0);
      const state = String(raw.state || 'ongoing').trim().slice(0, 24);
      stmt.run(
        clanTag,
        seasonKey,
        state,
        startTime,
        endTime,
        toNum(raw.capitalTotalLoot ?? raw.capital_total_loot, 0, 20000000, true) ?? calcLoot,
        toNum(raw.raidsCompleted ?? raw.raids_completed, 0, 100, true) || 0,
        toNum(raw.totalAttacks ?? raw.total_attacks, 0, 500, true) ?? calcAttacks,
        toNum(raw.enemyDistrictsDestroyed ?? raw.enemy_districts_destroyed, 0, 500, true) || 0,
        toNum(raw.offensiveReward ?? raw.offensive_reward, 0, 5000, true) || 0,
        toNum(raw.defensiveReward ?? raw.defensive_reward, 0, 5000, true) || 0,
        json(members, []),
        json(raw, {}),
        capturedAt,
        ts
      );
      saved++;
    }
    touchDeviceAndClanTx(db, auth, clanTag, String(data.clan_name || data.clanName || '').trim(), ts, deps.generateInviteCode);
  });
  tx();
  return { ok: true, clanTag, saved };
}

// ---- 5. 上报国服排行榜（Top200，供全小程序用户公开查看） ----

function reportRankings(data, deps) {
  // 排行榜属于全服公共数据，校验任意合法监控设备或全局令牌（不绑定单一部落白名单）
  deps.authenticateMonitorToken(data, '');
  const boardType = String((data && (data.boardType || data.board_type || data.type)) || '').trim();
  if (!VALID_RANKING_BOARDS.has(boardType)) {
    const err = new Error('排行榜类型无效，仅支持 clan / player / builderClan / builderPlayer / capital');
    err.status = 400;
    throw err;
  }
  const rawItems = Array.isArray(data.items) ? data.items : [];
  if (!rawItems.length) {
    const err = new Error('排行榜 items 不能为空');
    err.status = 400;
    throw err;
  }

  const items = [];
  for (let i = 0; i < Math.min(rawItems.length, 200); i++) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object') continue;
    const tag = normalizeTag(raw.tag) || `#CN${i + 1}`;
    const name = String(raw.name || '').trim().slice(0, 64);
    if (!name) continue;
    const rank = toNum(raw.rank, 1, 500, true) || (i + 1);
    const previousRank = toNum(raw.previousRank ?? raw.previous_rank, 1, 500, true) || rank;
    const clanLevel = toNum(raw.clanLevel ?? raw.clan_level, 1, 60, true) || 0;
    const badgeId = toNum(raw.badgeId ?? raw.badge_id, 0, 0xffffffff, true) || 0;
    const badgeUrls = ensureClanBadgeUrlsObj(badgeId, clanLevel || 1, raw.badgeUrls, '');

    const base = {
      tag,
      name,
      rank,
      previousRank,
    };
    if (boardType === 'clan' || boardType === 'builderClan' || boardType === 'capital') {
      base.clanLevel = clanLevel || 1;
      base.members = toNum(raw.members, 0, 50, true) || 0;
      base.badgeId = badgeId;
      if (badgeUrls) base.badgeUrls = badgeUrls;
      if (boardType === 'clan') base.clanPoints = toNum(raw.clanPoints ?? raw.points ?? raw.score, 0, 1000000000, true) || 0;
      if (boardType === 'builderClan') base.clanBuilderBasePoints = toNum(raw.clanBuilderBasePoints ?? raw.points ?? raw.score, 0, 1000000000, true) || 0;
      if (boardType === 'capital') base.clanCapitalPoints = toNum(raw.clanCapitalPoints ?? raw.points ?? raw.score, 0, 1000000000, true) || 0;
    } else {
      base.expLevel = toNum(raw.expLevel ?? raw.exp_level, 1, 500, true) || 0;
      base.townHallLevel = toNum(raw.townHallLevel ?? raw.th, 1, 25, true) || 0;
      if (boardType === 'player') base.trophies = toNum(raw.trophies ?? raw.points ?? raw.score, 0, 50000000, true) || 0;
      if (boardType === 'builderPlayer') base.builderBaseTrophies = toNum(raw.builderBaseTrophies ?? raw.points ?? raw.score, 0, 50000000, true) || 0;
      if (raw.clan && typeof raw.clan === 'object') {
        const cLvl = toNum(raw.clan.clanLevel, 1, 60, true) || 1;
        const cBid = toNum(raw.clan.badgeId, 0, 0xffffffff, true) || 0;
        base.clan = {
          tag: normalizeTag(raw.clan.tag),
          name: String(raw.clan.name || '').trim().slice(0, 64),
          badgeUrls: ensureClanBadgeUrlsObj(cBid, cLvl, raw.clan.badgeUrls, ''),
        };
      }
      if (raw.league) base.league = raw.league;
      if (raw.leagueTier) base.leagueTier = raw.leagueTier;
    }
    items.push(base);
  }

  const db = getDb();
  const ts = now();
  const capturedAt = Number(data.captured_at || data.capturedAt) || ts;
  const season = String(data.season || `${new Date(capturedAt).getUTCFullYear()}-${String(new Date(capturedAt).getUTCMonth() + 1).padStart(2, '0')}`).slice(0, 16);

  db.prepare(`
    INSERT INTO war_monitor_rankings (board_type, season, item_count, items_json, captured_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(board_type) DO UPDATE SET
      season = excluded.season,
      item_count = excluded.item_count,
      items_json = excluded.items_json,
      captured_at = excluded.captured_at,
      updated_at = excluded.updated_at
  `).run(boardType, season, items.length, json(items, []), capturedAt, ts);

  return { ok: true, boardType, season, count: items.length };
}

// ---- 6. 查询 API（全部输出 Supercell 兼容结构，无缝复用小程序现有页面） ----

function getRankings(data) {
  const boardType = String((data && (data.boardType || data.board_type || data.type)) || 'clan').trim();
  if (!VALID_RANKING_BOARDS.has(boardType)) {
    return { ok: false, message: `未知排行榜类型: ${boardType}` };
  }
  const db = getDb();
  const row = db.prepare('SELECT * FROM war_monitor_rankings WHERE board_type = ?').get(boardType);
  if (!row) {
    return { ok: true, boardType, season: '', updatedAt: 0, items: [] };
  }
  const items = parseJson(row.items_json, []).map((it) => {
    if (it && it.badgeId && !it.badgeUrls) {
      const urls = ensureClanBadgeUrlsObj(it.badgeId, it.clanLevel || 1, null, '');
      if (urls) return { ...it, badgeUrls: urls };
    }
    return it;
  });
  return {
    ok: true,
    boardType,
    season: row.season || '',
    updatedAt: row.captured_at || row.updated_at || 0,
    items,
  };
}

function buildMergedWarLog(db, clanTag, limit) {
  const archives = db.prepare('SELECT * FROM war_monitor_war_archive WHERE clan_tag = ? ORDER BY end_epoch DESC, updated_at DESC LIMIT ?').all(clanTag, limit);
  const logs = db.prepare('SELECT * FROM war_monitor_war_log WHERE clan_tag = ? ORDER BY end_time DESC LIMIT ?').all(clanTag, limit);
  const out = [];
  const seenKeys = new Set();

  for (const a of archives) {
    if (a.phase !== 'war_ended') continue;
    const endTime = a.end_epoch ? epochToCocIso(a.end_epoch) : epochToCocIso(Math.floor(a.captured_at / 1000));
    const oppBadgeUrl = a.opp_badge_id ? ensureClanBadgeUrl(a.opp_badge_id, a.opp_clan_level || 1) : '';
    const ourBadgeUrl = a.our_badge_id ? ensureClanBadgeUrl(a.our_badge_id, a.our_clan_level || 1) : '';
    const dedup = `${endTime.slice(0, 8)}_${a.opp_clan}`;
    seenKeys.add(dedup);
    out.push({
      source: 'archive',
      warKey: a.war_key,
      result: a.result || computeWarResult('war_ended', a.our_stars, a.opp_stars, a.our_destruction, a.opp_destruction),
      endTime,
      teamSize: a.team_size,
      attacksPerMember: a.attacks_per_member || 2,
      clan: {
        tag: a.clan_tag,
        name: a.our_clan,
        clanLevel: a.our_clan_level,
        badgeUrl: ourBadgeUrl,
        badgeUrls: ourBadgeUrl ? { small: ourBadgeUrl, medium: ourBadgeUrl, large: ourBadgeUrl } : undefined,
        stars: a.our_stars,
        destructionPercentage: a.our_destruction,
        attacks: a.our_attacks_used,
      },
      opponent: {
        tag: a.opp_clan_tag,
        name: a.opp_clan,
        clanLevel: a.opp_clan_level,
        badgeUrl: oppBadgeUrl,
        badgeUrls: oppBadgeUrl ? { small: oppBadgeUrl, medium: oppBadgeUrl, large: oppBadgeUrl } : undefined,
        stars: a.opp_stars,
        destructionPercentage: a.opp_destruction,
        attacks: a.opp_attacks_used,
      },
    });
  }

  for (const l of logs) {
    const dedup = `${String(l.end_time || '').slice(0, 8)}_${l.opp_name}`;
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);
    const oppBadgeUrl = l.opp_badge_id ? ensureClanBadgeUrl(l.opp_badge_id, l.opp_level || 1) : '';
    out.push({
      source: 'warlog',
      result: l.result,
      endTime: l.end_time,
      teamSize: l.team_size,
      attacksPerMember: l.attacks_per_member || 2,
      clan: {
        tag: l.clan_tag,
        stars: l.our_stars,
        destructionPercentage: l.our_destruction,
      },
      opponent: {
        tag: l.opp_tag,
        name: l.opp_name,
        clanLevel: l.opp_level,
        badgeUrl: oppBadgeUrl,
        badgeUrls: oppBadgeUrl ? { small: oppBadgeUrl, medium: oppBadgeUrl, large: oppBadgeUrl } : undefined,
        stars: l.opp_stars,
        destructionPercentage: l.opp_destruction,
      },
    });
  }

  out.sort((a, b) => String(b.endTime || '').localeCompare(String(a.endTime || '')));
  return out.slice(0, limit);
}

function getWarArchive(ctx, data, deps) {
  deps.requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (!clanTag) return { ok: false, message: '缺少部落标签 clanTag' };
  if (!deps.canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落战绩归档');
    err.status = 403;
    throw err;
  }
  const limit = Math.max(1, Math.min(50, Number(data && data.limit) || 20));
  const archives = db.prepare('SELECT * FROM war_monitor_war_archive WHERE clan_tag = ? ORDER BY end_epoch DESC, updated_at DESC LIMIT ?').all(clanTag, limit);
  return {
    ok: true,
    clanTag,
    warLog: buildMergedWarLog(db, clanTag, limit),
    archiveCount: archives.length,
    memberWarStats: computeMemberWarStats(archives),
  };
}

function getCwlSeason(ctx, data, deps) {
  deps.requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (!clanTag) return { ok: false, message: '缺少部落标签 clanTag' };
  if (!deps.canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落联赛数据');
    err.status = 403;
    throw err;
  }
  const season = String((data && data.season) || '').trim();
  const row = season
    ? db.prepare('SELECT * FROM war_monitor_cwl_seasons WHERE clan_tag = ? AND season = ?').get(clanTag, season)
    : db.prepare('SELECT * FROM war_monitor_cwl_seasons WHERE clan_tag = ? ORDER BY season DESC LIMIT 1').get(clanTag);
  if (!row) {
    return { ok: true, clanTag, season: '', group: null, warsByTag: {}, capturedAt: 0 };
  }
  const group = parseJson(row.group_json, null);
  if (group && Array.isArray(group.clans)) {
    group.clans = group.clans.map((c) => {
      if (c && c.badgeId && !c.badgeUrls) {
        return { ...c, badgeUrls: ensureClanBadgeUrlsObj(c.badgeId, c.clanLevel || 1, null, '') };
      }
      return c;
    });
  }
  return {
    ok: true,
    clanTag,
    season: row.season,
    state: row.state,
    group,
    warsByTag: parseJson(row.wars_json, {}),
    capturedAt: row.captured_at,
  };
}

function getCapitalRaid(ctx, data, deps) {
  deps.requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (!clanTag) return { ok: false, message: '缺少部落标签 clanTag' };
  if (!deps.canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落都城突袭数据');
    err.status = 403;
    throw err;
  }
  const limit = Math.max(1, Math.min(20, Number(data && data.limit) || 10));
  const rows = db.prepare('SELECT * FROM war_monitor_raid_seasons WHERE clan_tag = ? ORDER BY start_time DESC, updated_at DESC LIMIT ?').all(clanTag, limit);
  const items = rows.map((r) => ({
    seasonKey: r.season_key,
    state: r.state,
    startTime: r.start_time,
    endTime: r.end_time,
    capitalTotalLoot: r.capital_total_loot,
    raidsCompleted: r.raids_completed,
    totalAttacks: r.total_attacks,
    enemyDistrictsDestroyed: r.enemy_districts_destroyed,
    offensiveReward: r.offensive_reward,
    defensiveReward: r.defensive_reward,
    members: parseJson(r.members_json, []),
    capturedAt: r.captured_at,
  }));
  return { ok: true, clanTag, items };
}

/**
 * 一次性返回国服监控部落详情页所需的全部数据（部落名片、50人名单、战争日志、长期战绩统计、都城突袭、入退部动态、CWL/当前战状态）。
 */
function getClanBundle(ctx, data, deps) {
  deps.requireLogin(ctx);
  const db = getDb();
  const clanTag = normalizeTag(data && (data.clanTag || data.clan_tag));
  if (!clanTag) return { ok: false, message: '缺少部落标签 clanTag' };
  if (!deps.canViewClan(db, ctx.openid, clanTag)) {
    const err = new Error('暂无权限查看该部落详情，请向首领获取 6 位邀请码加入');
    err.status = 403;
    throw err;
  }

  const rosterRow = db.prepare('SELECT * FROM war_monitor_clan_rosters WHERE clan_tag = ?').get(clanTag);
  const clanMeta = db.prepare('SELECT * FROM war_monitor_clans WHERE clan_tag = ?').get(clanTag);
  const latestSnapRows = db.prepare('SELECT * FROM war_monitor_snapshots WHERE clan_tag = ? ORDER BY captured_at DESC, id DESC LIMIT 10').all(clanTag);
  const latestSnap = latestSnapRows.find((r) => parseJson(r.raw_json, {}).complete !== false) || latestSnapRows[0] || null;
  const latestRaw = latestSnap ? parseJson(latestSnap.raw_json, {}) : {};
  const latestSum = latestRaw.summary || {};

  const archives = db.prepare('SELECT * FROM war_monitor_war_archive WHERE clan_tag = ? ORDER BY end_epoch DESC, updated_at DESC LIMIT 20').all(clanTag);
  const warLog = buildMergedWarLog(db, clanTag, 20);
  const memberWarStats = computeMemberWarStats(archives);

  const raidRows = db.prepare('SELECT * FROM war_monitor_raid_seasons WHERE clan_tag = ? ORDER BY start_time DESC, updated_at DESC LIMIT 10').all(clanTag);
  const capitalSeasons = raidRows.map((r) => ({
    seasonKey: r.season_key,
    state: r.state,
    startTime: r.start_time,
    endTime: r.end_time,
    capitalTotalLoot: r.capital_total_loot,
    raidsCompleted: r.raids_completed,
    totalAttacks: r.total_attacks,
    enemyDistrictsDestroyed: r.enemy_districts_destroyed,
    offensiveReward: r.offensive_reward,
    defensiveReward: r.defensive_reward,
    members: parseJson(r.members_json, []),
    capturedAt: r.captured_at,
  }));

  const latestCwl = db.prepare('SELECT season, state, captured_at FROM war_monitor_cwl_seasons WHERE clan_tag = ? ORDER BY season DESC LIMIT 1').get(clanTag);
  const rosterEvents = db.prepare('SELECT id, event_type, player_tag, player_name, detail_json, created_at FROM war_monitor_roster_events WHERE clan_tag = ? ORDER BY created_at DESC, id DESC LIMIT 30').all(clanTag)
    .map((e) => ({
      id: e.id,
      eventType: e.event_type,
      playerTag: e.player_tag,
      playerName: e.player_name,
      detail: parseJson(e.detail_json, {}),
      createdAt: e.created_at,
    }));

  let clan = null;
  let members = [];
  let hasRosterSnapshot = false;

  if (rosterRow) {
    hasRosterSnapshot = true;
    clan = parseJson(rosterRow.clan_json, {});
    members = parseJson(rosterRow.members_json, []).map((m) => (
      (m && !m.leagueTier && m.leagueTierId !== undefined && m.leagueTierId !== null)
        ? { ...m, leagueTier: getLeagueTierById(m.leagueTierId) }
        : m
    ));
    const badgeUrl = (clanMeta && clanMeta.custom_badge_url)
      || (rosterRow.badge_id ? ensureClanBadgeUrl(rosterRow.badge_id, rosterRow.clan_level || 1) : '')
      || rosterRow.badge_url || '';
    clan.badgeUrls = ensureClanBadgeUrlsObj(rosterRow.badge_id, rosterRow.clan_level, clan.badgeUrls, badgeUrl);
    clan.memberList = members;
  } else if (latestSnap || clanMeta) {
    // 尚未抓过部落50人名单时，仍自动用已有的部落战监控快照拼出可用详情页 + 历史归档战绩
    const ourBadgeUrl = (clanMeta && clanMeta.custom_badge_url)
      || (latestSum.our_badge_id ? ensureClanBadgeUrl(latestSum.our_badge_id, latestSum.our_clan_level || 1) : '')
      || latestSum.our_badge_url || '';
    const warWins = warLog.filter((w) => w.result === 'win').length;
    const warTies = warLog.filter((w) => w.result === 'tie').length;
    const warLosses = warLog.filter((w) => w.result === 'lose').length;
    const rawMembers = Array.isArray(latestRaw.members) ? latestRaw.members : [];
    members = rawMembers.map((m, idx) => ({
      tag: m.tag || `#W${m.pos || (idx + 1)}`,
      name: m.name || `成员${idx + 1}`,
      role: 'member',
      townHallLevel: Number(m.th || 0),
      trophies: 0,
      donations: 0,
      donationsReceived: 0,
      clanRank: m.pos || (idx + 1),
    }));
    clan = {
      tag: clanTag,
      name: (clanMeta && clanMeta.clan_name) || (latestSnap && latestSnap.our_clan) || clanTag,
      type: 'inviteOnly',
      description: '已接入国服只读监控 · 部落成员捐兵快照待采集（战况与归档统计已自动同步）',
      location: { name: 'China', countryCode: 'CN' },
      isWarLogPublic: true,
      warFrequency: 'always',
      clanLevel: Number(latestSum.our_clan_level || 1),
      badgeUrls: ourBadgeUrl ? { small: ourBadgeUrl, medium: ourBadgeUrl, large: ourBadgeUrl } : undefined,
      clanPoints: 0,
      clanBuilderBasePoints: 0,
      clanCapitalPoints: 0,
      warWins,
      warTies,
      warLosses,
      warWinStreak: 0,
      members: members.length,
      memberList: members,
    };
  }

  const cwlActive = !!(latestCwl && (latestCwl.state === 'preparation' || latestCwl.state === 'inWar'));
  const activeWarPhase = latestSnap ? latestSnap.phase : '';

  return {
    ok: true,
    clanTag,
    hasRosterSnapshot,
    clan,
    members,
    warLog,
    archiveCount: archives.length,
    memberWarStats,
    capitalSeasons,
    rosterEvents,
    cwlActive,
    hasCwlData: !!latestCwl,
    latestCwlSeason: latestCwl ? latestCwl.season : '',
    activeWarPhase,
    capturedAt: (rosterRow && rosterRow.captured_at) || (latestSnap && latestSnap.captured_at) || 0,
  };
}

module.exports = {
  archiveWarSnapshotTx,
  computeMemberWarStats,
  reportClanRoster,
  reportWarLog,
  reportCwlSeason,
  reportCapitalRaid,
  reportRankings,
  getRankings,
  getWarArchive,
  getCwlSeason,
  getCapitalRaid,
  getClanBundle,
};
