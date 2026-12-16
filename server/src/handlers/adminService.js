'use strict';

// Load the service .env before reading ADMIN_CODE.
require('../config');
const { getDb } = require('../db');

const SIGNUPS = 'cwl_signups';
const JSON_COLUMNS = {
  apiHeroesForWar_json: 'apiHeroesForWar',
  heroesForWar_json: 'heroesForWar',
  targetClanTags_json: 'targetClanTags',
  targetClans_json: 'targetClans',
};

function checkAdminCode(adminCode) {
  const correctCode = process.env.ADMIN_CODE;
  if (!correctCode) {
    console.error('adminService: ADMIN_CODE 环境变量未配置');
    return { ok: false, message: '服务端配置异常，请联系管理员' };
  }
  if (!adminCode || adminCode !== correctCode) {
    return { ok: false, message: '管理口令错误' };
  }
  return { ok: true };
}

function checkClanPermission(openid, clanTag) {
  if (!clanTag) return { ok: false, message: '缺少部落标签' };

  // Fail closed: a SQLite error must never grant access based on the code alone.
  const binding = getDb().prepare(`
    SELECT role FROM coc_player_bindings
    WHERE _openid = ? AND verified = 1 AND clanTag = ? AND role IN ('leader', 'coLeader')
    LIMIT 1
  `).get(openid, clanTag);

  if (binding) return { ok: true, role: binding.role };
  return { ok: false, message: '你不是该部落的首领或副首领，无权管理' };
}

function checkAdmin(data, openid) {
  const codeResult = checkAdminCode(data.adminCode);
  if (!codeResult.ok) return codeResult;

  if (data.clanTag) {
    const permission = checkClanPermission(openid, data.clanTag);
    if (!permission.ok) return permission;
  }
  return { ok: true, message: '验证成功' };
}

function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function mapSignup(row) {
  const record = { ...row, _id: String(row.id) };
  for (const [column, property] of Object.entries(JSON_COLUMNS)) {
    record[property] = parseJson(record[column], []);
    delete record[column];
  }
  if ('verified' in record) record.verified = !!record.verified;
  return record;
}

function listSignups(data, openid) {
  const { adminCode, clanTag } = data;
  if (!clanTag) return { ok: false, message: '缺少部落标签' };

  const codeResult = checkAdminCode(adminCode);
  if (!codeResult.ok) return codeResult;

  const permission = checkClanPermission(openid, clanTag);
  if (!permission.ok) return permission;

  const records = getDb().prepare(`
    SELECT * FROM ${SIGNUPS}
    WHERE assignedClanTag = ? OR signupClanTag = ? OR preferredClanTag = ? OR currentClanTag = ?
      OR EXISTS (
        SELECT 1 FROM json_each(cwl_signups.targetClanTags_json)
        WHERE upper(ltrim(value, '#')) = upper(ltrim(?, '#'))
      )
    ORDER BY townHallLevel DESC, heroTotalLevel DESC
    LIMIT 200
  `).all(clanTag, clanTag, clanTag, clanTag, clanTag).map(mapSignup);
  return { ok: true, records };
}

async function adminService({ action, data = {}, openid }) {
  if (action === 'health') return { ok: true, service: 'adminService' };
  if (!openid) throw Object.assign(new Error('未登录或登录已过期'), { status: 401 });

  try {
    switch (action) {
      case 'checkAdmin':
        return checkAdmin(data, openid);
      case 'listSignups':
        return listSignups(data, openid);
      default:
        return { ok: false, message: `未知 action: ${action}` };
    }
  } catch (err) {
    console.error('adminService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}

module.exports = { adminService };
