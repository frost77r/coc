'use strict';

const crypto = require('node:crypto');
const { getDb, now } = require('../db');
const config = require('../config');

const ARMY_CATEGORIES = new Set(['legend', 'war', 'cwl', 'fun']);
const LAYOUT_TYPES = new Set(['fun', 'ranked', 'war']);
const MAX_ARMIES_PER_USER = 200;
const MAX_LAYOUTS_PER_USER = 100;

const ts = () => (typeof now === 'function' ? now() : Date.now());
const db = () => (typeof getDb === 'function' ? getDb() : getDb);

function trimStr(v, maxLen) {
  return String(v == null ? '' : v).trim().slice(0, maxLen);
}

function safeRemoteImageUrl(url) {
  const s = trimStr(url, 500);
  if (!s) return '';
  if (/^https?:\/\/(tmp|usr)\b/i.test(s) || /^wxfile:\/\//i.test(s)) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function normalizeArmyInput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const code = trimStr(raw.code, 800);
  if (!code) return null;
  const cat = ARMY_CATEGORIES.has(raw.category) ? raw.category : 'legend';
  const id = trimStr(raw.id, 64) || ('army_' + crypto.randomBytes(6).toString('hex'));
  const createdAt = Number(raw.createdAt || raw.created_at) || ts();
  return {
    id,
    title: trimStr(raw.title, 40) || '未命名配兵',
    category: cat,
    code,
    note: trimStr(raw.note, 120),
    sourceText: trimStr(raw.sourceText, 80),
    createdAt
  };
}

function normalizeLayoutInput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const link = trimStr(raw.link, 500);
  if (!link) return null;
  const type = LAYOUT_TYPES.has(raw.type) ? raw.type : 'fun';
  const id = trimStr(raw.id || raw._id, 64) || ('layout_' + crypto.randomBytes(6).toString('hex'));
  const createdAt = Number(raw.createdAt || raw.created_at) || ts();
  return {
    id,
    name: trimStr(raw.name, 40) || '未命名阵型',
    type,
    link,
    imageUrl: safeRemoteImageUrl(raw.imageUrl),
    createdAt
  };
}

function mapArmyRow(r) {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    code: r.code,
    note: r.note,
    sourceText: r.sourceText,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapLayoutRow(r) {
  return {
    _id: r.id,
    id: r.id,
    name: r.name,
    type: r.type,
    link: r.link,
    imageUrl: r.imageUrl,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function listArmies(openid) {
  const rows = db().prepare(
    'SELECT id, title, category, code, note, sourceText, created_at, updated_at FROM coc_saved_armies WHERE _openid = ? ORDER BY created_at DESC LIMIT ?'
  ).all(openid, MAX_ARMIES_PER_USER);
  return { ok: true, armies: rows.map(mapArmyRow) };
}

function upsertArmyRow(openid, item, overwriteExisting) {
  const t = ts();
  const existing = db().prepare(
    'SELECT id FROM coc_saved_armies WHERE _openid = ? AND (id = ? OR code = ?) LIMIT 1'
  ).get(openid, item.id, item.code);

  if (existing) {
    if (overwriteExisting) {
      const collision = db().prepare(
        'SELECT id FROM coc_saved_armies WHERE _openid = ? AND code = ? AND id != ? LIMIT 1'
      ).get(openid, item.code, existing.id);
      if (collision) return 'DUPLICATE';
      db().prepare(
        'UPDATE coc_saved_armies SET title = ?, category = ?, code = ?, note = ?, sourceText = ?, updated_at = ? WHERE id = ? AND _openid = ?'
      ).run(item.title, item.category, item.code, item.note, item.sourceText, t, existing.id, openid);
    }
    return existing.id;
  }

  const count = db().prepare('SELECT COUNT(1) AS cnt FROM coc_saved_armies WHERE _openid = ?').get(openid).cnt;
  if (count >= MAX_ARMIES_PER_USER) return null;

  db().prepare(
    'INSERT INTO coc_saved_armies (id, _openid, title, category, code, note, sourceText, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(item.id, openid, item.title, item.category, item.code, item.note, item.sourceText, item.createdAt, t);
  return item.id;
}

function saveArmy(e, openid) {
  const item = normalizeArmyInput(e.army || e);
  if (!item) return { ok: false, message: '配兵代码不能为空' };
  const id = upsertArmyRow(openid, item, true);
  if (id === 'DUPLICATE') return { ok: false, message: '该配兵代码已存在' };
  if (!id) return { ok: false, message: `配兵收藏已达上限（${MAX_ARMIES_PER_USER}套）` };
  return { ok: true, id, ...listArmies(openid) };
}

function deleteArmy(e, openid) {
  const id = trimStr(e.id, 64);
  const code = trimStr(e.code, 800);
  if (!id && !code) return { ok: false, message: '缺少配兵标识' };
  if (id) {
    db().prepare('DELETE FROM coc_saved_armies WHERE _openid = ? AND id = ?').run(openid, id);
  } else {
    db().prepare('DELETE FROM coc_saved_armies WHERE _openid = ? AND code = ?').run(openid, code);
  }
  return { ok: true, ...listArmies(openid) };
}

function syncArmies(e, openid) {
  const incoming = Array.isArray(e.armies) ? e.armies.slice(0, MAX_ARMIES_PER_USER) : [];
  const run = db().transaction((items) => {
    for (const raw of items) {
      const item = normalizeArmyInput(raw);
      if (item) upsertArmyRow(openid, item, false);
    }
  });
  run(incoming);
  return { ok: true, synced: true, ...listArmies(openid) };
}

function listLayouts(openid) {
  const rows = db().prepare(
    'SELECT id, name, type, link, imageUrl, created_at, updated_at FROM coc_saved_layouts WHERE _openid = ? ORDER BY created_at DESC LIMIT ?'
  ).all(openid, MAX_LAYOUTS_PER_USER);
  return { ok: true, layouts: rows.map(mapLayoutRow) };
}

function upsertLayoutRow(openid, item, overwriteExisting) {
  const t = ts();
  const existing = db().prepare(
    'SELECT id, imageUrl FROM coc_saved_layouts WHERE _openid = ? AND (id = ? OR link = ?) LIMIT 1'
  ).get(openid, item.id, item.link);

  if (existing) {
    if (overwriteExisting) {
      const collision = db().prepare(
        'SELECT id FROM coc_saved_layouts WHERE _openid = ? AND link = ? AND id != ? LIMIT 1'
      ).get(openid, item.link, existing.id);
      if (collision) return 'DUPLICATE';
      const img = item.imageUrl || existing.imageUrl || '';
      db().prepare(
        'UPDATE coc_saved_layouts SET name = ?, type = ?, link = ?, imageUrl = ?, updated_at = ? WHERE id = ? AND _openid = ?'
      ).run(item.name, item.type, item.link, img, t, existing.id, openid);
    }
    return existing.id;
  }

  const count = db().prepare('SELECT COUNT(1) AS cnt FROM coc_saved_layouts WHERE _openid = ?').get(openid).cnt;
  if (count >= MAX_LAYOUTS_PER_USER) return null;

  db().prepare(
    'INSERT INTO coc_saved_layouts (id, _openid, name, type, link, imageUrl, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(item.id, openid, item.name, item.type, item.link, item.imageUrl, item.createdAt, t);
  return item.id;
}

function saveLayout(e, openid) {
  const item = normalizeLayoutInput(e.layout || e);
  if (!item) return { ok: false, message: '阵型链接不能为空' };
  const id = upsertLayoutRow(openid, item, true);
  if (id === 'DUPLICATE') return { ok: false, message: '该阵型链接已存在' };
  if (!id) return { ok: false, message: `阵型收藏已达上限（${MAX_LAYOUTS_PER_USER}个）` };
  return { ok: true, id, ...listLayouts(openid) };
}

function deleteLayout(e, openid) {
  const id = trimStr(e.id || e._id, 64);
  const link = trimStr(e.link, 500);
  if (!id && !link) return { ok: false, message: '缺少阵型标识' };
  if (id) {
    db().prepare('DELETE FROM coc_saved_layouts WHERE _openid = ? AND id = ?').run(openid, id);
  } else {
    db().prepare('DELETE FROM coc_saved_layouts WHERE _openid = ? AND link = ?').run(openid, link);
  }
  return { ok: true, ...listLayouts(openid) };
}

function syncLayouts(e, openid) {
  const incoming = Array.isArray(e.layouts) ? e.layouts.slice(0, 100) : [];
  const run = db().transaction((items) => {
    for (const raw of items) {
      const item = normalizeLayoutInput(raw);
      if (item) upsertLayoutRow(openid, item, false);
    }
  });
  run(incoming);
  return { ok: true, synced: true, ...listLayouts(openid) };
}

async function toolboxService(ctx) {
  const e = ctx.data || {};
  const openid = ctx.openid;
  if (ctx.action === 'health') {
    return {
      ok: true,
      service: 'toolboxService',
      proxyEnabled: !!config.cocProxyBaseUrl,
      proxyBaseLength: config.cocProxyBaseUrl.length
    };
  }
  if (!openid) {
    const err = new Error('未登录或登录已过期');
    err.status = 401;
    throw err;
  }
  try {
    switch (ctx.action) {
      case 'listArmies': return listArmies(openid);
      case 'saveArmy': return saveArmy(e, openid);
      case 'deleteArmy': return deleteArmy(e, openid);
      case 'syncArmies': return syncArmies(e, openid);
      case 'listLayouts': return listLayouts(openid);
      case 'saveLayout': return saveLayout(e, openid);
      case 'deleteLayout': return deleteLayout(e, openid);
      case 'syncLayouts': return syncLayouts(e, openid);
      default: return { ok: false, message: `未知 action: ${ctx.action}` };
    }
  } catch (err) {
    console.error('toolboxService 异常:', err);
    return { ok: false, message: '服务异常，请稍后重试' };
  }
}

module.exports = { toolboxService };
