'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const Database = require('better-sqlite3');

const dbPath = process.env.SQLITE_PATH || '/opt/coc-api/data/coc.db';
const backupDir = process.env.SQLITE_BACKUP_DIR || path.join(path.dirname(dbPath), 'backups');
const now = new Date();
const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const label = now.getDay() === 0 ? 'weekly' : 'daily';
const output = path.join(backupDir, `coc-${label}-${stamp}.db.gz`);
let tempFile;

function integrity(file) {
  const check = new Database(file, { readonly: true, fileMustExist: true });
  try { return check.pragma('integrity_check', { simple: true }); }
  finally { check.close(); }
}

(async () => {
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(backupDir, 0o700);
  tempFile = path.join(backupDir, `.coc-backup-${process.pid}-${Date.now()}.db`);
  const source = new Database(dbPath, { readonly: true, fileMustExist: true });
  try { await source.backup(tempFile); }
  finally { source.close(); }
  fs.chmodSync(tempFile, 0o600);
  const result = integrity(tempFile);
  if (result !== 'ok') throw new Error(`SQLite integrity_check failed: ${result}`);
  const compressed = zlib.gzipSync(fs.readFileSync(tempFile), { level: 9 });
  const fd = fs.openSync(output, 'wx', 0o600);
  try { fs.writeFileSync(fd, compressed); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  fs.chmodSync(output, 0o600);
  const restoreProbe = path.join(os.tmpdir(), `coc-backup-check-${process.pid}-${Date.now()}.db`);
  try {
    fs.writeFileSync(restoreProbe, zlib.gunzipSync(fs.readFileSync(output)), { mode: 0o600, flag: 'wx' });
    const restoredCheck = integrity(restoreProbe);
    if (restoredCheck !== 'ok') throw new Error(`Compressed backup integrity_check failed: ${restoredCheck}`);
  } finally { try { fs.unlinkSync(restoreProbe); } catch {} }

  const files = fs.readdirSync(backupDir)
    .filter((name) => /^coc-(daily|weekly)-\d{8}T\d{6}Z\.db\.gz$/.test(name))
    .map((name) => ({ name, weekly: name.startsWith('coc-weekly-') }))
    .sort((a, b) => b.name.localeCompare(a.name));
  const daily = files.filter((item) => !item.weekly);
  const weekly = files.filter((item) => item.weekly);
  for (const item of [...daily.slice(14), ...weekly.slice(4)]) fs.unlinkSync(path.join(backupDir, item.name));
  if (tempFile) fs.unlinkSync(tempFile);
  console.log(`backup=${output}`);
  console.log(`integrity_check=ok retention=daily:14 weekly:4`);
})().catch((error) => {
  console.error(`SQLite backup failed; artifacts retained in ${backupDir}:`, error.stack || error);
  process.exitCode = 1;
});
