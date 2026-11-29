// LOOP-P P15：客服/寄件人/运营参数——统一视图（客服 WhatsApp、寄件人、运费、出金参数、回收率、
// 地区开关、banner ratio、补发上限）显示来源与审计；更新走既有专用端点的同一存储（不另起第二份配置）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p15-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p15-ops-params-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';

test('P15 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
});

test('P15 (a) GET operations：九类参数聚合——每类带 store 来源；缺省值如实', async () => {
  const r = await request('GET', handle.url + '/admin/config/center/operations', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  for (const k of ['service_config', 'ship_from', 'shipping_mx', 'cashout', 'recycle_rate', 'region_policy', 'banner_ratio', 'wallet_grant', 'uif_uma']) {
    assert.ok(d[k], '分组在: ' + k);
    assert.ok(d[k].store, k + ' 有 store 来源标注');
  }
  // 缺省形态
  assert.strictEqual(d.banner_ratio.ratio, '16 / 9', 'banner ratio 缺省');
  assert.ok(d.wallet_grant.max_single_cents > 0, '补发上限缺省有限值（G-27）');
});

test('P15 (b) 保存客服 WhatsApp：写同一 track_settings 存储；非法 WhatsApp 号拒', async () => {
  const base = handle.url;
  const bad = await request('POST', base + '/admin/config/center/operations/service', { token: superToken, body: { whatsapp: 'abc-def!' } });
  assert.strictEqual(bad.body.code, 422, '非号码拒');
  const ok = await request('POST', base + '/admin/config/center/operations/service', { token: superToken, body: { whatsapp: '55 1234 5678' } });
  assert.strictEqual(ok.body.code, 200);
  const row = JSON.parse(handle.db.prepare("SELECT value FROM track_settings WHERE key = 'service_config'").get().value);
  assert.ok(row.whatsapp.includes('5512345678') || row.whatsapp.includes('55 1234 5678'), '写入同一存储');
  // 更新后总览反映新值 + updated_at
  const r = await request('GET', base + '/admin/config/center/operations', { token: superToken });
  assert.ok(String(r.body.data.service_config.whatsapp).includes('55'), '总览回读');
});

test('P15 (c) 保存寄件人信息：六字段清洗入库（SHIP_FROM_* env 缺省展示；表单写 track_settings 覆盖）', async () => {
  const base = handle.url;
  const ok = await request('POST', base + '/admin/config/center/operations/ship_from', { token: superToken, body: { name: 'Caja MX', phone: '5512345678', street: 'Av. Reforma 123', city: 'CDMX', state: 'CDMX', zip: '01000' } });
  assert.strictEqual(ok.body.code, 200);
  const row = JSON.parse(handle.db.prepare("SELECT value FROM track_settings WHERE key = 'ship_from'").get().value);
  assert.strictEqual(row.name, 'Caja MX');
  assert.ok(/5512345678/.test(row.phone), '电话清洗入库');
  const bad = await request('POST', base + '/admin/config/center/operations/ship_from', { token: superToken, body: { zip: 'abc' } });
  assert.strictEqual(bad.body.code, 422, '坏邮编拒');
});

test('P15 (d) 参数审计：service/ship_from 更新写审计（operations_update）', () => {
  const rows = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'operations_update' ORDER BY id DESC LIMIT 3").all();
  assert.ok(rows.length >= 2, 'operations_update 审计 ≥2');
});

test('P15 清理', async () => { await stopApp(handle); });
