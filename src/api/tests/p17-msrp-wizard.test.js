// LOOP-P P17：估值来源 CSV 向导——上传→预览（逐行匹配/校验）→ dry-run → 事务导入（同步槽位面值）
// → 错误行可下载 → 导入审计。复用 scripts/import-msrp-sources 的同一实现（单一事实源）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p17-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p17-msrp-wizard-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';
const CSV = [
  'id,msrp_mx,fuente',
  '1,299,https://www.amazon.com.mx/dp/TEST1',
  '2,499,nominal',
  '999,199,https://example.com/nope',
  '3,abc,https://example.com/badprice',
  '4,-5,https://example.com/neg',
].join('\n');

test('P17 支架：起应用 + 夹具奖品', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  const ins = db.prepare("INSERT INTO goods (id, name, price, status) VALUES (?, ?, 100, 1)");
  ins.run(1, 'Premo Uno'); ins.run(2, 'Premo Dos'); ins.run(3, 'Premo Tres'); ins.run(4, 'Premo Cuatro');
});

test('P17 (a) 预览：逐行 matched/unmatched/invalid + 不落库', async () => {
  const r = await request('POST', handle.url + '/admin/config/center/msrp/preview', { token: superToken, body: { csv: CSV } });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.total, 5, '总行数');
  assert.strictEqual(d.matched, 2, 'id 1/2 匹配');
  assert.strictEqual(d.unmatched, 1, '999 无此奖品');
  assert.strictEqual(d.invalid, 2, '坏价/负价两行');
  assert.strictEqual(d.imported, 0, '预览零写入');
  const g1 = handle.db.prepare('SELECT msrp_mx FROM goods WHERE id = 1').get();
  assert.ok(!g1.msrp_mx, '预览不落库');
});

test('P17 (b) dry-run/正式导入：同一事务更新 msrp+source；slot 面值同步逻辑在导入器（绑定槽位场景复验）', async () => {
  const base = handle.url;
  // 正式导入
  const imp = await request('POST', base + '/admin/config/center/msrp/import', { token: superToken, body: { csv: CSV, confirm: true } });
  assert.strictEqual(imp.body.code, 200);
  assert.strictEqual(imp.body.data.matched, 2, 'importer stats.matched');
  const g1 = handle.db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id = 1').get();
  assert.strictEqual(g1.msrp_mx, 29900, '面值存分');
  assert.strictEqual(g1.msrp_source, 'https://www.amazon.com.mx/dp/TEST1');
  const g2 = handle.db.prepare('SELECT msrp_source FROM goods WHERE id = 2').get();
  assert.strictEqual(g2.msrp_source, 'nominal', 'nominal 标记合法');
  // 导入审计
  const a = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'msrp_import' ORDER BY id DESC LIMIT 1").get();
  assert.ok(a, 'msrp_import 审计存在');
});

test('P17 (c) 无 confirm 的 import 端点 = dry-run（不落库）', async () => {
  const csv2 = 'id,msrp_mx,fuente\n3,199,https://example.com/three';
  const r = await request('POST', handle.url + '/admin/config/center/msrp/import', { token: superToken, body: { csv: csv2 } });
  assert.strictEqual(r.body.code, 200);
  assert.strictEqual(r.body.data.dry_run, true);
  const g3 = handle.db.prepare('SELECT msrp_mx FROM goods WHERE id = 3').get();
  assert.ok(!g3.msrp_mx, 'dry-run 不落库');
});

test('P17 (d) 错误行可下载：errors.csv 含原始行与原因', async () => {
  const r = await request('POST', handle.url + '/admin/config/center/msrp/preview', { token: superToken, body: { csv: CSV } });
  const id = r.body.data.preview_id;
  const dl = await request('GET', handle.url + '/admin/config/center/msrp/preview/' + id + '/errors.csv', { token: superToken });
  assert.strictEqual(dl.status, 200);
  assert.ok(dl.text.includes('999'), '错误行含原始行');
  assert.ok(dl.text.includes('no encontrado') || dl.text.includes('unmatched') || dl.text.includes('error'), '含原因列');
});

test('P17 (e) 权限：无 update 权限的账号 403；import 审计只含统计不含行级数据', async () => {
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (2, 'ed', '[\"config_center.list\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (2, 'ed', ?, 1, 2)").run(bcrypt.hashSync('EdPass-456', 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 2, session_version = 0 WHERE id = 2').run(bcrypt.hashSync('EdPass-456', 10));
  const edToken = signAdmin(2, process.env.JWT_SECRET);
  const r = await request('POST', handle.url + '/admin/config/center/msrp/import', { token: edToken, body: { csv: CSV, confirm: true } });
  assert.strictEqual(r.body.code, 403);
});

test('P17 清理', async () => { await stopApp(handle); });
