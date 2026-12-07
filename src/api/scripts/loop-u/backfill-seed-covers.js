/**
 * backfill-seed-covers.js — U13（LOOP-U）：为种子奖品（goods 10000–10499）回填封面 URL。
 * 数据源：h5/public/assets/mx/manifest.json（U03 已改名真扩展），URL 形态 /assets/mx/goods/<id>.<ext>，
 * 由 H5 侧直出（dev=vite public / prod=h5-dist）。幂等：仅填 NULL；写 admin_log。
 *
 *   MX_DB_PATH=<临时库> node scripts/loop-u/backfill-seed-covers.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
require('../lib/require-db-path')('MX_DB_PATH');

const REPO = path.resolve(__dirname, '../../../..');
const db = new Database(process.env.MX_DB_PATH, { fileMustExist: true });
const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'src/h5/public/assets/mx/manifest.json'), 'utf8'));

const tx = db.transaction(() => {
  let filled = 0, kept = 0;
  const goods = db.prepare('SELECT id, cover, cover_image FROM goods WHERE id BETWEEN 10000 AND 10499').all();
  const upd = db.prepare('UPDATE goods SET cover=?, cover_image=COALESCE(cover_image,?) WHERE id=?');
  for (const g of goods) {
    const entry = manifest.goods[String(g.id)];
    const url = entry && entry.url;
    if (!url) continue;
    if (g.cover || g.cover_image) { kept++; continue; }
    upd.run(url, url, g.id);
    filled++;
  }
  // 盒封面：blind_box 8001–8012 用 mx/manifest 的 boxes SVG
  const updBox = db.prepare('UPDATE blind_box SET cover_image=? WHERE id=? AND (cover_image IS NULL OR cover_image=\'\')');
  let boxesFilled = 0;
  for (const [id, url] of Object.entries(manifest.boxes || {})) {
    const r = updBox.run(url, Number(id));
    boxesFilled += r.changes;
  }
  console.log('[backfill-seed-covers] goods filled=' + filled + ' kept=' + kept + ' boxes filled=' + boxesFilled);
  try {
    db.prepare("INSERT INTO admin_log (admin_id, action, url, ip, created_at) VALUES (1, 'backfill-seed-covers', 'scripts/loop-u/backfill-seed-covers.js', 'loop-u', datetime('now'))").run();
  } catch { /* 审计列差异不阻塞 */ }
});
tx();
db.close();
console.log('[backfill-seed-covers] OK');
