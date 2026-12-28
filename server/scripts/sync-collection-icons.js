'use strict';
/**
 * 将缺失的 105 个藏品图标（ClashKing / Supercell Fankit / Wiki 原生 WebP）同步到自托管图标目录：
 *   node scripts/sync-collection-icons.js [/opt/coc-api/public/icons] [--force]
 */
const fs = require('node:fs');
const path = require('node:path');

const SOURCES_FILE = path.resolve(__dirname, '../data/collection-icon-sources.json');
const DEFAULT_OUT = '/opt/coc-api/public/icons';

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const outRoot = path.resolve(args.find(a => !a.startsWith('-')) || DEFAULT_OUT);

  const spec = JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8'));
  const items = Array.isArray(spec.items) ? spec.items : [];
  console.log(`[sync-collection-icons] target=${outRoot}, total=${items.length}, force=${force}`);

  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < items.length; i += 8) {
    const batch = items.slice(i, i + 8);
    await Promise.all(batch.map(async (item) => {
      const dest = path.join(outRoot, ...item.target.split('/'));
      if (!force && fs.existsSync(dest) && fs.statSync(dest).size > 256) {
        skipped++;
        return;
      }
      try {
        const res = await fetch(item.url, {
          headers: { Accept: 'image/webp,*/*' },
          signal: AbortSignal.timeout(20000)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 128) throw new Error(`unexpected small payload (${buf.length}B)`);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, buf);
        downloaded++;
      } catch (err) {
        failed++;
        console.error(`[sync-collection-icons] FAIL ${item.id} (${item.target}): ${err.message}`);
      }
    }));
  }

  console.log(`[sync-collection-icons] done: downloaded=${downloaded}, skipped=${skipped}, failed=${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[sync-collection-icons] fatal:', err && err.message || err);
  process.exit(1);
});
