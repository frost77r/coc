'use strict';
/** Two-level cache: memory LRU backed by SQLite for cross-restart reuse. */
const config = require('./config');
const { getDb } = require('./db');
const store = new Map();

function touch(key, entry) { store.delete(key); store.set(key, entry); }
function get(key) {
  const hot = store.get(key);
  if (hot) { touch(key, hot); return hot; }
  try {
    const row = getDb().prepare('SELECT payload_json, fetched_at_ms, expires_at_ms FROM coc_api_cache WHERE cache_key=?').get(key);
    if (!row) return null;
    const entry = { payload: JSON.parse(row.payload_json), fetchedAtMs: row.fetched_at_ms, expiresAtMs: row.expires_at_ms };
    touch(key, entry); trim(); return entry;
  } catch (err) { console.warn('[cache-read-failed]', err.message); return null; }
}
function set(key, payload, ttlMs) {
  const now = Date.now();
  const entry = { payload, fetchedAtMs: now, expiresAtMs: now + ttlMs };
  touch(key, entry); trim();
  try {
    getDb().prepare(`INSERT INTO coc_api_cache(cache_key, action, payload_json, fetched_at_ms, expires_at_ms, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload_json=excluded.payload_json,
      fetched_at_ms=excluded.fetched_at_ms, expires_at_ms=excluded.expires_at_ms, updated_at=excluded.updated_at`).run(
      key, String(key).split(':', 1)[0], JSON.stringify(payload), now, now + ttlMs, now);
  } catch (err) { console.warn('[cache-write-failed]', err.message); }
}
function trim() { while (store.size > config.cacheMaxEntries) store.delete(store.keys().next().value); }
function size() { return store.size; }
function del(key) { store.delete(key); try { getDb().prepare('DELETE FROM coc_api_cache WHERE cache_key=?').run(key); } catch (err) { console.warn('[cache-del-failed]', err.message); } }
module.exports = { get, set, size, del };
