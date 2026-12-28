'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const config = require('./config');

let db;

function initDatabase() {
  if (db) return db;
  const file = config.sqlitePath;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  db = new Database(file);
  try { fs.chmodSync(file, 0o600); } catch { /* file permissions may be managed by the deployment unit */ }
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('temp_store = MEMORY');
  db.pragma('cache_size = -16000');
  try {
    const dir = path.dirname(file);
    fs.chmodSync(dir, 0o700);
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${file}${suffix}`;
      if (fs.existsSync(sidecar)) fs.chmodSync(sidecar, 0o600);
    }
  } catch { /* deployment permissions remain authoritative */ }
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const migrationsDir = path.resolve(__dirname, '../migrations');
  const migrations = fs.readdirSync(migrationsDir).filter((name) => /^\d+_.+\.sql$/.test(name)).sort();
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((row) => row.version));
  const apply = db.transaction((version, sql) => {
    db.exec(sql);
    db.prepare('INSERT INTO schema_migrations(version, applied_at) VALUES (?, ?)').run(version, Date.now());
  });
  for (const name of migrations) {
    if (!applied.has(name)) apply(name, fs.readFileSync(path.join(migrationsDir, name), 'utf8'));
  }
  return db;
}

function getDb() { return db || initDatabase(); }
function now() { return Date.now(); }
function json(value, fallback) {
  try { return JSON.stringify(value === undefined ? fallback : value); } catch { return JSON.stringify(fallback); }
}
function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

module.exports = { initDatabase, getDb, now, json, parseJson };
