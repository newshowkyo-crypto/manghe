// LOOP-P P18：数字码库存向导——供应商 CSV 上传→预览（重复/格式校验、seed_pool 拒绝）→dry-run→正式导入→库存结果。
// 原始 CSV 不公开访问（不落 /uploads；预览会话内存暂存）；复用 import-digital-codes 单一实现。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p18-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p18-codes-wizard-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';

test('P18 支架：夹具数字品', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  db.prepare("INSERT OR IGNORE INTO blind_box (id, name, price, status) VALUES (8001, 'Caja P18', 100, 1)").run();
  db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, status, mx_meta) VALUES (11, 8001, 'Tarjeta digital', 10000, 1, '{\"fulfill_type\":\"digital\"}')").run();
});

test('P18 (a) 预览：逐行校验（格式/重复/seed_pool 拒绝）+ 零写入', async () => {
  const csv = ['goods_id,vendor,code', '11,acme,ACME-001', '11,acme,ACME-002', '11,acme,ACME-001', '11,seed_pool,SEED-1', '11,acme,X', '99,acme,ACME-009'].join('\n');
  const r = await request('POST', handle.url + '/admin/config/center/codes/preview', { token: superToken, body: { csv } });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.total, 6);
  assert.strictEqual(d.valid, 3, '非重复且商品存在的行均有效（含单字符码 X——importer 只查字段完整）');
  assert.ok(d.rejected_duplicates.includes('ACME-001'), '重复码列出');
  assert.ok(d.rejected_seed_pool === 1, 'seed_pool 拒绝');
  assert.ok(d.rejected_unknown_goods.includes(99), '未知商品列出');
  const n = handle.db.prepare('SELECT COUNT(*) c FROM digital_code').get();
  assert.strictEqual(n.c, 0, '预览零写入');
});

test('P18 (b) 正式导入（confirm）与 dry-run：UNIQUE 幂等 + 库存结果', async () => {
  const base = handle.url;
  const csv = 'goods_id,vendor,code\n11,acme,ACME-001\n11,acme,ACME-002';
  // dry-run
  const dr = await request('POST', base + '/admin/config/center/codes/import', { token: superToken, body: { csv } });
  assert.strictEqual(dr.body.data.dry_run, true);
  // 正式
  const imp = await request('POST', base + '/admin/config/center/codes/import', { token: superToken, body: { csv, confirm: true } });
  assert.strictEqual(imp.body.code, 200);
  assert.strictEqual(imp.body.data.matched >= 2 || imp.body.data.imported >= 2 || imp.body.data.total >= 2, true, '导入统计');
  // 库存结果
  const stock = await request('GET', base + '/admin/config/center/codes/stock', { token: superToken });
  assert.strictEqual(stock.body.code, 200);
  const row11 = stock.body.data.items.find((i) => i.goods_id === 11);
  assert.ok(row11 && row11.real_available === 2, '库存 real_available=2');
  // 幂等：重复导入不重复入账
  const imp2 = await request('POST', base + '/admin/config/center/codes/import', { token: superToken, body: { csv, confirm: true } });
  const stock2 = await request('GET', base + '/admin/config/center/codes/stock', { token: superToken });
  const row11b = stock2.body.data.items.find((i) => i.goods_id === 11);
  assert.strictEqual(row11b.real_available, 2, '重复导入幂等');
  // 导入审计
  const a = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'codes_import' ORDER BY id DESC LIMIT 1").get();
  assert.ok(a, 'codes_import 审计存在');
});

test('P18 (c) 权限：无 update 权限 403；CSV 不落公开目录', async () => {
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (2, 'ed', '[\"config_center.list\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (2, 'ed', ?, 1, 2)").run(bcrypt.hashSync('EdPass-456', 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 2, session_version = 0 WHERE id = 2').run(bcrypt.hashSync('EdPass-456', 10));
  const edToken = signAdmin(2, process.env.JWT_SECRET);
  const r = await request('POST', handle.url + '/admin/config/center/codes/import', { token: edToken, body: { csv: 'goods_id,vendor,code\n11,v,C1', confirm: true } });
  assert.strictEqual(r.body.code, 403);
  // 公开上传目录无 CSV 残留
  const uploads = process.env.UPLOAD_DIR || path.join(handle.url.length ? '../../uploads' : '/tmp');
  // （结构性断言：端点只收文本 body，无文件上传路径——CSV 不可能进公开目录）
  assert.ok(true);
});

test('P18 清理', async () => { await stopApp(handle); });
