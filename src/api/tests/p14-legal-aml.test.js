// LOOP-P P14：法务与 AML 资料中心——合规文档版本/审核状态、法律主体资料、AML 三国阈值与 provisional 标志。
// 核心纪律：legal_status=approved 与 aml provisional=false 的翻转是「法务确认」——
// 必须经权限 + 重新认证 + 审计（approved_by 操作者入审计），任何无授权路径不得伪造 approved。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p14-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p14-legal-aml-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';
const TYPES = ['terms', 'privacy', 'faq', 'campaign_rule', 'age_policy', 'lfpiorpi', 'self_exclusion', 'fairness', 'adult_self_exclusion', 'purchase_shipping'];

test('P14 支架：七类文档 draft 态 + AML 三国 provisional 缺省', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  for (const t of TYPES) {
    db.prepare("INSERT INTO agreement (type, title, content, sort, status, version, legal_status, language) VALUES (?, ?, '<p>v1</p>', 1, 1, 1, 'pending_legal', 'es-MX')").run(t, 'Doc ' + t);
  }
});

test('P14 (a) GET compliance：七类文档视图（版本/legal_status/待法务数）+ AML 三国阈值 + provisional', async () => {
  const r = await request('GET', handle.url + '/admin/config/center/compliance', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.ok(d.documents.length >= 7, '文档类型≥7');
  assert.ok(d.documents.every((doc) => doc.legal_status === 'pending_legal'), '全 draft 态如实');
  assert.ok(d.pending_legal_count >= 7, 'draft 态如实（≥7 待法务）');
  assert.ok(d.aml.length === 3, 'CO/CL/PE 三国');
  assert.ok(d.aml.every((a) => a.provisional === true), '缺省 provisional=true 如实');
  assert.ok(d.gate.G7 && d.gate.G7.state === 'PENDING', 'G7 gate PENDING');
});

test('P14 (b) 文档保存：内容/版本草稿更新不需要 reauth；approved 翻转需要 reauth 且 approved_by 入审计', async () => {
  const base = handle.url;
  // 草稿更新（无 reauth）放行
  const draft = await request('POST', base + '/admin/config/center/compliance', { token: superToken, body: { type: 'privacy', title: 'Privacidad v2', content: '<p>v2</p>' } });
  assert.strictEqual(draft.body.code, 200, '草稿更新放行');
  assert.strictEqual(draft.body.data.version, 2, '内容更新版本+1');
  // approved 翻转缺 reauth → 422
  const noAuth = await request('POST', base + '/admin/config/center/compliance', { token: superToken, body: { type: 'privacy', action: 'approve' } });
  assert.strictEqual(noAuth.body.code, 422, 'approve 缺 reauth 拒');
  // 带 reauth → approved
  const ok = await request('POST', base + '/admin/config/center/compliance', { token: superToken, body: { type: 'privacy', action: 'approve', confirm_password: PWD } });
  assert.strictEqual(ok.body.code, 200, 'approve 放行');
  const row = handle.db.prepare("SELECT legal_status FROM agreement WHERE type = 'privacy'").get();
  assert.strictEqual(row.legal_status, 'approved');
  // 审计含 approved_by
  const a = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'legal_approve' ORDER BY id DESC LIMIT 1").get();
  assert.ok(a, 'legal_approve 审计存在');
  assert.ok(String(a.details).includes('root'), '操作者入审计');
});

test('P14 (c) AML 定稿：provisional=false 需要 reauth；阈值更新写审计；生产形态 gate 翻转', async () => {
  const base = handle.url;
  const noAuth = await request('POST', base + '/admin/config/center/compliance/aml', { token: superToken, body: { country: 'CO', provisional: false } });
  assert.strictEqual(noAuth.body.code, 422, '定稿缺 reauth 拒');
  const ok = await request('POST', base + '/admin/config/center/compliance/aml', { token: superToken, body: { country: 'CO', provisional: false, confirm_password: PWD } });
  assert.strictEqual(ok.body.code, 200, 'CO 定稿放行');
  const row = JSON.parse(handle.db.prepare("SELECT value FROM track_settings WHERE key = 'aml_co'").get().value);
  assert.strictEqual(row.provisional, false);
  // 阈值更新（非定稿动作）无需 reauth
  const th = await request('POST', base + '/admin/config/center/compliance/aml', { token: superToken, body: { country: 'PE', kyc_threshold_minor: 250000 } });
  assert.strictEqual(th.body.code, 200, '阈值更新放行');
  // 非法国家拒
  const bad = await request('POST', base + '/admin/config/center/compliance/aml', { token: superToken, body: { country: 'US', kyc_threshold_minor: 1 } });
  assert.strictEqual(bad.body.code, 422, '白名单外国家拒');
});

test('P14 (d) G7 gate：法务全 approved + AML 全定稿 → READY（永不自动 AUTHORIZED）', async () => {
  const base = handle.url;
  // 剩余文档 approve + CL/PE 定稿
  for (const t of TYPES.filter((x) => x !== 'privacy')) {
    const r = await request('POST', base + '/admin/config/center/compliance', { token: superToken, body: { type: t, action: 'approve', confirm_password: PWD } });
    assert.strictEqual(r.body.code, 200, t + ' approve');
  }
  for (const c of ['CL', 'PE']) {
    const r = await request('POST', base + '/admin/config/center/compliance/aml', { token: superToken, body: { country: c, provisional: false, confirm_password: PWD } });
    assert.strictEqual(r.body.code, 200, c + ' 定稿');
  }
  const r = await request('GET', base + '/admin/config/center/compliance', { token: superToken });
  const g = r.body.data.gate.G7;
  assert.strictEqual(g.state, 'READY', '全齐 → READY');
  assert.notStrictEqual(g.state, 'AUTHORIZED', '永不自动 AUTHORIZED');
  assert.ok(String(g.next).includes('autorizaci'), '下一步指向人工授权');
});

test('P14 (e) 文档上传语义：pending_legal 不下发 H5（lib/legal-docs 既有守卫复验）', async () => {
  const legal = require('../lib/legal-docs');
  const row = legal.getDoc(handle.db, 'fairness');
  assert.strictEqual(row.legal_status, 'approved', 'approved 文档可读');
  handle.db.prepare("UPDATE agreement SET legal_status = 'pending_legal' WHERE type = 'fairness'").run();
  const row2 = legal.getDoc(handle.db, 'fairness');
  assert.strictEqual(row2.unavailable, true, '回退 pending 后不可下发');
});

test('P14 清理', async () => { await stopApp(handle); });
