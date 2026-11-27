// N54（红线 14 / G-14）：奖品估值来源导入工具。
//   MX_DB_PATH=<库路径> node scripts/import-msrp-sources.js --file <csv> [--dry-run]
// CSV 列：奖品 id（goods.id）或精确名称（二选一，id 优先）、估值（比索，存分为 msrp_mx）、来源（绝对 http(s) 链接或 nominal）
// 行为：按行匹配（id 优先，名称次之、须全库精确唯一），同一事务里更新 goods.msrp_mx 与 goods.msrp_source，
//   并把引用该奖品的在售槽位 blind_box_goods.mx_meta.value_cents 一并更新为同一估值（打款基数与公示金额都来自槽位面值）。
// 校验失败的行（来源非法、估值非正数、找不到且名称不唯一）跳过并计数；正式导入写 admin_audit_log（操作人 import-msrp-sources）。
'use strict';
const fs = require('fs');

/** 来源合法形式：绝对 http(s) 链接，或现金券一类「面值即估值」的标记 nominal（N47 同一判定） */
function isValidSource(s) {
  if (s === 'nominal') return true;
  if (!/^https?:\/\//i.test(s)) return false;
  try { const u = new URL(s); return !!u.hostname; } catch { return false; }
}

function toCents(pesos) {
  const n = Number(String(pesos).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100);
}

/**
 * 解析 CSV → 行对象数组（可测）：{ id?, name?, pesos, source }
 */
function parseCsv(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  let start = 0;
  let cols = null; // header 列索引：{ key, pesos, source }
  const first = lines[0].toLowerCase();
  if (first.includes('id') || first.includes('nombre') || first.includes('name') || first.includes('msrp')) {
    start = 1;
    const head = lines[0].split(',').map((s) => s.trim().toLowerCase());
    const idxOf = (...names) => head.findIndex((h) => names.some((n) => h.includes(n)));
    cols = {
      key: idxOf('goods_id', 'id', 'nombre', 'name'),
      pesos: idxOf('msrp', 'peso', 'valor'),
      source: idxOf('fuente', 'source'),
    };
    if (cols.key < 0) cols.key = 0;
    if (cols.pesos < 0) cols.pesos = cols.key === 0 ? 1 : 0;
    if (cols.source < 0) cols.source = Math.max(cols.key, cols.pesos) + 1;
  }
  const rows = [];
  for (let i = start; i < lines.length; i++) {
    const parts = lines[i].split(',').map((s) => s.trim());
    const row = { raw: lines[i] };
    if (/^\d+$/.test(parts[0])) {
      // id 行：[id, (nombre), msrp, fuente]——nombre 列可省略
      if (parts.length >= 4) { row.id = Number(parts[0]); row.pesos = parts[2]; row.source = parts[3]; }
      else if (parts.length >= 3) { row.id = Number(parts[0]); row.pesos = parts[1]; row.source = parts[2]; }
      else { rows.push({ raw: lines[i], error: '列数不足（需 id 或名称、估值、来源）' }); continue; }
    } else {
      // 名称行：[nombre, msrp, fuente]
      if (parts.length >= 3) { row.name = parts[0]; row.pesos = parts[1]; row.source = parts[2]; }
      else { rows.push({ raw: lines[i], error: '列数不足（需 id 或名称、估值、来源）' }); continue; }
    }
    rows.push(row);
  }
  return rows;
}

/**
 * 核心导入（可测）：在 db 上执行。返回统计。
 */
function importSources(db, csvText, { dryRun = false, operator = 'import-msrp-sources' } = {}) {
  const rows = parseCsv(csvText);
  const stats = { total: rows.length, matched: 0, unmatched: 0, invalid: 0, slots_updated: 0, dry_run: dryRun };
  const details = [];
  const getGById = db.prepare('SELECT id, name, msrp_mx, msrp_source FROM goods WHERE id = ?');
  const getGByName = db.prepare('SELECT id, name, msrp_mx, msrp_source FROM goods WHERE name = ?');
  const updGoods = db.prepare('UPDATE goods SET msrp_mx = ?, msrp_source = ? WHERE id = ?');
  const getSlots = db.prepare('SELECT id, mx_meta FROM blind_box_goods WHERE status = 1');
  const updSlot = db.prepare('UPDATE blind_box_goods SET mx_meta = ? WHERE id = ?');

  // 预解析 + 校验（不落库）
  const plan = [];
  for (const row of rows) {
    if (row.error) { stats.invalid++; details.push({ row: row.raw, status: 'invalid', why: row.error }); continue; }
    const cents = toCents(row.pesos);
    if (cents === null) { stats.invalid++; details.push({ row: row.raw, status: 'invalid', why: '估值不是正数' }); continue; }
    if (!isValidSource(row.source)) { stats.invalid++; details.push({ row: row.raw, status: 'invalid', why: '来源非法（须为绝对 http(s) 链接或 nominal）' }); continue; }
    let g = null;
    if (row.id !== undefined) {
      g = getGById.get(row.id);
      if (!g) { stats.unmatched++; details.push({ row: row.raw, status: 'unmatched', why: `奖品 id ${row.id} 不存在` }); continue; }
    } else {
      const hits = db.prepare('SELECT id, name FROM goods WHERE name = ?').all(row.name);
      if (hits.length !== 1) { stats.unmatched++; details.push({ row: row.raw, status: 'unmatched', why: hits.length === 0 ? '名称未找到' : '名称不唯一（' + hits.length + ' 条）' }); continue; }
      g = hits[0];
    }
    plan.push({ goods: g, cents, source: row.source, raw: row.raw });
    stats.matched++;
  }

  // 槽位同步计划：在售槽位里 mx_meta.goods_id 命中 plan 的 → value_cents 更新为同一估值
  const centsById = new Map(plan.map((p) => [p.goods.id, p.cents]));
  const slotPlan = [];
  if (plan.length) {
    for (const s of getSlots.all()) {
      try {
        const mx = JSON.parse(s.mx_meta || '{}');
        if (mx.goods_id && centsById.has(mx.goods_id) && mx.value_cents !== centsById.get(mx.goods_id)) {
          slotPlan.push({ id: s.id, meta: mx, newCents: centsById.get(mx.goods_id) });
        }
      } catch { /* 坏 meta 跳过 */ }
    }
  }

  // 打印（dry-run 与正式都打印目标库与将写入行数）
  console.log(`[import-msrp-sources] 匹配 ${stats.matched} / 未匹配 ${stats.unmatched} / 校验失败 ${stats.invalid}；将写入 goods ${plan.length} 行 + 在售槽位 ${slotPlan.length} 行${dryRun ? '（--dry-run，不落库）' : ''}`);
  for (const d of details.slice(0, 10)) console.log(`  [${d.status}] ${String(d.raw || '').slice(0, 70)} — ${d.why}`);

  if (dryRun) return stats;

  const tx = db.transaction(() => {
    for (const p of plan) updGoods.run(p.cents, p.source, p.goods.id);
    for (const s of slotPlan) {
      s.meta.value_cents = s.newCents;
      updSlot.run(JSON.stringify(s.meta), s.id);
      stats.slots_updated++;
    }
    db.prepare("INSERT INTO admin_audit_log (admin_id, admin_username, action, resource, resource_id, details) VALUES (0, ?, 'msrp_import', 'goods', NULL, ?)")
      .run(operator, JSON.stringify({ matched: stats.matched, unmatched: stats.unmatched, invalid: stats.invalid, slots_updated: stats.slots_updated }));
  });
  tx();
  return stats;
}

function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes('--dry-run');
  const fileIdx = argv.indexOf('--file');
  const file = fileIdx >= 0 ? argv[fileIdx + 1] : null;
  if (!file) { console.error('用法: MX_DB_PATH=<库路径> node scripts/import-msrp-sources.js --file <csv> [--dry-run]'); process.exit(1); }
  const dbPath = require('./lib/require-db-path')('MX_DB_PATH'); // G-90：显式库路径
  const csvText = fs.readFileSync(file, 'utf8');
  const rows = parseCsv(csvText);
  console.log(`[import-msrp-sources] 目标库: ${dbPath}${dryRun ? '（--dry-run，不落库）' : ''}`);
  console.log(`[import-msrp-sources] 将写入的行数: ${rows.filter((r) => !r.error).length}`);
  const { getDB } = require('../lib/db');
  const stats = importSources(getDB(), csvText, { dryRun });
  console.log(`[import-msrp-sources] 完成: matched=${stats.matched} unmatched=${stats.unmatched} invalid=${stats.invalid}${dryRun ? '' : ' slots_updated=' + stats.slots_updated}`);
  if (stats.invalid || stats.unmatched) process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { importSources, parseCsv, isValidSource, toCents };
