/**
 * apply-demo-msrp.js — U06（LOOP-U）：为导入目录演示奖品补估值与来源（一次性演示数据准备）。
 *
 *   MX_DB_PATH=<临时库> node scripts/loop-u/apply-demo-msrp.js [--source <url|nominal>]
 *
 * 口径（红线 14 / G-14 / G-64）：
 *   - 现金直出奖品（slot.special=cash_direct）→ msrp_source='nominal'（面值即估值）
 *   - 其余奖品 → --source 给出的绝对 URL（演示环境用目录来源页；生产必须运营提供真实可溯源链接）
 *   - msrp_mx = 槽位 value_cents（打款基数与公示价同源）；同事务里幂等更新，重复执行零改动。
 *   - 只更新 id>=20000 的导入奖品，不触碰种子奖品（10000–10499 保持无来源=合规下架态）。
 */
'use strict';
const Database = require('better-sqlite3');
require('../lib/require-db-path')('MX_DB_PATH');

const argv = process.argv.slice(2);
const idx = argv.indexOf('--source');
const source = idx >= 0 ? String(argv[idx + 1]).trim() : 'nominal';
if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(source) && source.toLowerCase() !== 'nominal') {
  console.error('[apply-demo-msrp] FATAL: --source 必须是绝对 http(s) 链接或 nominal');
  process.exit(1);
}

const db = new Database(process.env.MX_DB_PATH, { fileMustExist: true });
const tx = db.transaction(() => {
  // 每个导入奖品：面值 = 引用它的在售槽位 value_cents（同一奖品多盒引用时面值一致——导入器已保证）
  const goods = db.prepare('SELECT id FROM goods WHERE id >= 20000').all();
  let nominal = 0, url = 0, unchanged = 0;
  for (const g of goods) {
    const slot = db.prepare("SELECT CAST(json_extract(mx_meta,'$.value_cents') AS INTEGER) v, json_extract(mx_meta,'$.special') sp FROM blind_box_goods WHERE CAST(json_extract(mx_meta,'$.goods_id') AS INTEGER)=? LIMIT 1").get(g.id);
    if (!slot) continue;
    const src = slot.sp === 'cash_direct' ? 'nominal' : source;
    const cur = db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id=?').get(g.id);
    if (cur.msrp_mx === slot.v && cur.msrp_source === src) { unchanged++; continue; }
    db.prepare('UPDATE goods SET msrp_mx=?, msrp_source=? WHERE id=?').run(slot.v, src, g.id);
    if (src === 'nominal') nominal++; else url++;
  }
  console.log('[apply-demo-msrp] nominal=' + nominal + ' url=' + url + ' unchanged=' + unchanged);
  try {
    db.prepare("INSERT INTO admin_log (admin_id, action, url, ip, created_at) VALUES (1, ?, 'scripts/loop-u/apply-demo-msrp.js', 'apply-demo-msrp', datetime('now'))").run('apply-demo-msrp source=' + source);
  } catch { /* 审计列差异不阻塞 */ }
});
tx();
db.close();
console.log('[apply-demo-msrp] OK');
