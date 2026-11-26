// LOOP-K N32（G-60/G-64）：全新库中文与外币指称扫描器。
// 范围：库的全部表（sqlite_master 除 sqlite_*）文本列逐行取回在 JS 判定。
// 两类命中：(a) 汉字 U+3400–4DBF / U+4E00–9FFF——任何表文本列；
//           (b) 人民币与外币指称——只在内容列清单内判（track_settings 等配置列不算）。
// 直接运行必须显式指定 MX_DB_PATH、不设默认值（G-06/G-90）。
const { getDB } = require('../lib/db');

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF]/;
// 内容列清单（写死）：奖品/分类/盒子/活动/协议的可读文本
const CONTENT_COLUMNS = [
  ['goods', 'name'], ['goods', 'desc_text'],
  ['goods_category', 'name'], ['goods_category', 'remark'],
  ['blind_box', 'name'], ['blind_box', 'desc_text'],
  ['campaign_config', 'name'], ['campaign_config', 'config'],
  ['agreement', 'title'], ['agreement', 'content'],
  ['auth_group', 'name'],
];
const CURRENCY_PATTERNS = ['¥', '￥', '人民币', 'RMB', 'CNY', 'USD', 'US$', '美元'];

function scanDb(db) {
  const hits = [];
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all().map((r) => r.name);
  const contentSet = new Map();
  for (const [t, c] of CONTENT_COLUMNS) {
    if (!contentSet.has(t)) contentSet.set(t, new Set());
    contentSet.get(t).add(c);
  }
  for (const table of tables) {
    let columns;
    try { columns = db.prepare(`PRAGMA table_info(${JSON.stringify(table).slice(1, -1)})`).all(); }
    catch { continue; }
    const textCols = columns.filter((c) => /TEXT|VARCHAR/i.test(c.type || '') || c.type === '').map((c) => c.name);
    if (!textCols.length) continue;
    let rows;
    try { rows = db.prepare(`SELECT rowid AS __rid, ${textCols.map((c) => JSON.stringify(c).slice(1, -1)).join(', ')} FROM ${JSON.stringify(table).slice(1, -1)}`).all(); }
    catch { continue; }
    const contentCols = contentSet.get(table) || new Set();
    for (const row of rows) {
      for (const col of textCols) {
        const v = row[col];
        if (typeof v !== 'string' || !v) continue;
        if (HAN.test(v)) { hits.push({ table, column: col, rowid: row.__rid, sample: v.slice(0, 60), kind: 'han' }); continue; }
        // 外币指称只在内容列判
        if (contentCols.has(col)) {
          for (const p of CURRENCY_PATTERNS) {
            if (v.includes(p)) { hits.push({ table, column: col, rowid: row.__rid, sample: v.slice(0, 60), kind: 'currency:' + p }); break; }
          }
        }
      }
    }
  }
  return hits;
}

module.exports = { scanDb, CONTENT_COLUMNS, CURRENCY_PATTERNS };

if (require.main === module) {
  if (!process.env.MX_DB_PATH) {
    console.error('未指定 MX_DB_PATH：该扫描器必须显式指定目标库路径，不设默认值（拒绝运行）');
    process.exit(1);
  }
  const db = getDB();
  const hits = scanDb(db);
  for (const h of hits) console.log(`${h.table}.${h.column}#${h.rowid} [${h.kind}] ${h.sample}`);
  console.log(`hits: ${hits.length}`);
  process.exitCode = hits.length ? 1 : 0;
}
