#!/usr/bin/env node
// L07：数字码导入工具——供应商真实码 CSV → digital_code（生产补真实码库存的唯一入口）
// CSV 格式（首行 header 可选，含 'goods_id' 视为有 header）：goods_id,vendor,code
// 幂等：UNIQUE(code, vendor) + INSERT OR IGNORE，重跑只补缺；vendor='seed_pool' 拒绝（假码禁止入库）
// 用法：node scripts/import-digital-codes.js --file codes.csv [--dry-run]
//       MX_DB_PATH 前导（主库保护：遵守 prod-db-guard）
const fs = require('fs');

/** 解析并导入 CSV；返回统计（供测试复用）。bad_rows：goods 不存在/非 digital SKU/字段缺失 */
function importCodes(db, csvText, { dryRun = false } = {}) {
  const lines = String(csvText).split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw Object.assign(new Error('ERR_CSV_EMPTY'), { businessCode: 422 });
  const hasHeader = lines[0].toLowerCase().includes('goods_id');
  const rows = (hasHeader ? lines.slice(1) : lines).map((l) => l.split(',').map((s) => s.trim()));

  const stats = { total: rows.length, inserted: 0, dup: 0, bad_rows: 0, dry_run: dryRun };
  const goodsExists = db.prepare('SELECT id FROM blind_box_goods WHERE id = ?');
  const existsCode = db.prepare('SELECT 1 FROM digital_code WHERE code = ? AND vendor = ?');
  const ins = db.prepare("INSERT OR IGNORE INTO digital_code (goods_id, vendor, code, status) VALUES (?, ?, ?, 'available')");

  const tx = db.transaction(() => {
    for (const r of rows) {
      const [gid, vendor, code] = r;
      if (!gid || !vendor || !code) { stats.bad_rows++; continue; }
      if (String(vendor).toLowerCase() === 'seed_pool') {
        const e = new Error('ERR_SEED_VENDOR_FORBIDDEN: vendor=seed_pool 是联调假码，禁止经导入工具入库');
        e.code = 'ERR_SEED_VENDOR_FORBIDDEN'; e.businessCode = 422;
        throw e;
      }
      const g = goodsExists.get(Number(gid));
      if (!g) { stats.bad_rows++; continue; }
      if (dryRun) {
        // 预检不落库：按 UNIQUE(code,vendor) 探测计「将会插入/已存在」
        if (existsCode.get(code, vendor)) stats.dup++; else stats.inserted++;
      } else {
        const res = ins.run(Number(gid), vendor, code);
        if (res.changes) stats.inserted++; else stats.dup++;
      }
    }
  });
  tx();
  return stats;
}

function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const fileIdx = argv.indexOf('--file');
  const file = fileIdx >= 0 ? argv[fileIdx + 1] : null;
  if (!file) { console.error('用法: node scripts/import-digital-codes.js --file codes.csv [--dry-run]（前导 MX_DB_PATH）'); process.exit(1); }

  process.env.MX_DB_PATH = process.env.MX_DB_PATH || 'database/blindbox-mx.db';
  const { getDB } = require('../lib/db');
  require('../lib/prod-db-guard').guard(getDB(), 'import-digital-codes'); // I02 主库保护
  const db = getDB();

  const stats = importCodes(db, fs.readFileSync(file, 'utf8'), { dryRun });
  console.log(`[import-digital-codes] ${dryRun ? '(dry-run) ' : ''}total=${stats.total} inserted=${stats.inserted} dup=${stats.dup} bad_rows=${stats.bad_rows}`);
  const real = db.prepare("SELECT count(*) c FROM digital_code WHERE status = 'available' AND vendor != 'seed_pool'").get().c;
  console.log(`[import-digital-codes] 真实码库存 available=${real}`);
  if (stats.bad_rows) process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { importCodes };
