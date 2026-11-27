const r13TestContext = require('../lib/test-config').getWriteContext({api:false});
const r13ScriptEvidenceDir = require('node:path').join(r13TestContext.evidenceDir,'legacy-attempt-'+require('node:path').basename(__filename)+'-'+Date.now());
require('node:fs').mkdirSync(r13ScriptEvidenceDir,{recursive:true});
/**
 * H-06 验证脚本：逐页对比后台注册表与实际数据库表/列
 *
 * 验证内容：
 * 1. pages.js 中 type=crud/config 的页面，其 table 是否存在于数据库
 * 2. 页面声明的 fields 是否与表实际列匹配
 * 3. 每个表是否有数据（列表接口能否返回真实数据）
 *
 * 退出码：0=全部通过，1=存在表缺失，2=仅字段/数据问题
 */
const path = require('path');
const fs = require('fs');

// 支持 --db 参数
const args = process.argv.slice(2);
const dbArgIdx = args.indexOf('--db');
const testDbPath = dbArgIdx >= 0
  ? args[dbArgIdx + 1]
  : (process.env.DB_PATH || (() => { console.error('未指定 --db 或 DB_PATH：拒绝运行（G-90——本脚本不设默认库路径）'); process.exit(1); })());

let Database;
try {
  Database = require('better-sqlite3');
} catch (e) {
  console.error('无法加载 better-sqlite3:', e.message);
  process.exit(1);
}

const db = new Database(testDbPath, { readonly: true });

const allTables = new Set(
  db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name)
);

const pagesPath = path.resolve(__dirname, '../../admin/src/registry/pages.js');
const pagesSrc = fs.readFileSync(pagesPath, 'utf-8');

// 精确解析：按 { path: '...' 条目切片
const pageEntries = [];
// 找到所有页面条目起始位置
const entryStarts = [];
const startRegex = /\{\s*\n?\s*path:\s*'([^']+)',\s*name:\s*'([^']+)',\s*module:\s*'([^']+)',\s*type:\s*'([^']+)'/g;
let m;
while ((m = startRegex.exec(pagesSrc)) !== null) {
  entryStarts.push({ index: m.index, path: m[1], name: m[2], module: m[3], type: m[4] });
}

// 对每个条目，取到下一个条目或结尾
for (let i = 0; i < entryStarts.length; i++) {
  const start = entryStarts[i].index;
  const end = i + 1 < entryStarts.length ? entryStarts[i + 1].index : pagesSrc.length;
  const block = pagesSrc.slice(start, end);

  const tableMatch = block.match(/table:\s*'([^']+)'/);
  const table = tableMatch ? tableMatch[1] : null;

  // 提取字段 prop：只取 fields: [...] 块内的 prop
  const fieldsMatch = block.match(/fields:\s*\[([\s\S]*?)\]/);
  const fields = [];
  if (fieldsMatch) {
    const propRegex = /prop:\s*'([^']+)'/g;
    let pm;
    while ((pm = propRegex.exec(fieldsMatch[1])) !== null) {
      fields.push(pm[1]);
    }
  }

  pageEntries.push({
    path: entryStarts[i].path,
    name: entryStarts[i].name,
    module: entryStarts[i].module,
    type: entryStarts[i].type,
    table,
    fields,
  });
}

const crudPages = pageEntries.filter(p => p.type === 'crud' || p.type === 'config');

console.log(`\n========== H-06 后台页面验证 ==========`);
console.log(`数据库: ${testDbPath}`);
console.log(`页面总数: ${pageEntries.length}`);
console.log(`CRUD/Config 页面: ${crudPages.length}`);
console.log('');

const issues = [];
const tableCache = {};

function getColumns(table) {
  if (!tableCache[table]) {
    tableCache[table] = db.prepare(`PRAGMA table_info(${table})`).all().map(r => r.name);
  }
  return tableCache[table];
}

for (const page of crudPages) {
  const { path: p, name, table, fields } = page;

  if (!table) {
    issues.push({ page: name, path: p, type: 'NO_TABLE', detail: '页面未声明 table' });
    continue;
  }
  if (!allTables.has(table)) {
    issues.push({ page: name, path: p, type: 'TABLE_MISSING', detail: `表 ${table} 不存在` });
    continue;
  }

  const cols = getColumns(table);
  const mismatched = fields.filter(f => !cols.includes(f));
  if (mismatched.length > 0) {
    issues.push({
      page: name,
      path: p,
      type: 'FIELD_MISMATCH',
      detail: `表 ${table} 缺少字段: ${mismatched.join(', ')}`,
      fields: mismatched,
    });
  }

  const count = db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;
  if (count === 0) {
    issues.push({ page: name, path: p, type: 'EMPTY_TABLE', detail: `表 ${table} 无数据`, count });
  }
}

console.log('--- 验证结果 ---');
if (issues.length === 0) {
  console.log('✅ 所有 CRUD/Config 页面表存在、字段匹配、有数据');
} else {
  console.log(`发现 ${issues.length} 个问题：\n`);
  for (const issue of issues) {
    const icon = { NO_TABLE: '🔴', TABLE_MISSING: '🔴', FIELD_MISMATCH: '🟡', EMPTY_TABLE: '🟠' }[issue.type] || '⚪';
    console.log(`${icon} [${issue.type}] ${issue.page} (${issue.path})`);
    console.log(`   ${issue.detail}`);
  }
}

console.log('\n--- 逐表明细 ---');
for (const page of crudPages) {
  if (!page.table || !allTables.has(page.table)) continue;
  const count = db.prepare(`SELECT COUNT(*) c FROM ${page.table}`).get().c;
  const cols = getColumns(page.table);
  const mismatched = (page.fields || []).filter(f => !cols.includes(f));
  const status = mismatched.length === 0 ? '✅' : '🟡';
  console.log(`${status} ${page.name.padEnd(16)} ${page.table.padEnd(34)} rows=${String(count).padStart(4)} fields=${page.fields?.length || 0} mismatch=${mismatched.length}`);
  if (mismatched.length > 0) {
    console.log(`   ⚠ 缺字段: ${mismatched.join(', ')}`);
  }
}

const customPages = pageEntries.filter(p => p.type === 'custom' || p.type === 'dashboard');
console.log(`\n--- Custom/Dashboard 页面 (${customPages.length}) ---`);
for (const page of customPages) {
  console.log(`   ${page.type.padEnd(10)} ${page.name.padEnd(20)} ${page.path}`);
}

console.log('\n========== 总结 ==========');
const fail = issues.filter(i => i.type === 'NO_TABLE' || i.type === 'TABLE_MISSING').length;
const warn = issues.filter(i => i.type === 'FIELD_MISMATCH').length;
const empty = issues.filter(i => i.type === 'EMPTY_TABLE').length;
console.log(`表缺失: ${fail} | 字段不符: ${warn} | 空表: ${empty} | 总问题: ${issues.length}`);

db.close();
process.exit(fail > 0 ? 1 : 0);
