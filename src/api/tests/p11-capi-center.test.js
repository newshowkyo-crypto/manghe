// LOOP-P P11：CAPI 与追踪配置中心——配置中心聚合视图（token 掩码、事件白名单、真实外发确认与 gate 状态）。
// 既有 /admin/track/settings（M11/M18）保持不动；本卡新增 /admin/config/center/capi：
//   GET  —— 聚合 track_settings.capi + readiness 判据 + external gate G3 状态
//   POST —— 保存（复用 capi.setSettings；token 空值保旧；事件名白名单 + FirstOpen 主转化不可 off/不可改名）
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p11-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p11-capi-center-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
let editorToken = null;
const PWD = 'RootPass-321';
const TOKEN = 'EAAG-meta-token-1234567890';

test('P11 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (2, 'ed', '[\"config_center.list\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (2, 'ed', ?, 1, 2)").run(bcrypt.hashSync('EdPass-456', 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 2, session_version = 0 WHERE id = 2').run(bcrypt.hashSync('EdPass-456', 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  editorToken = signAdmin(2, process.env.JWT_SECRET);
});

test('P11 (a) GET capi：聚合视图——token 只回掩码+has_token；事件白名单全量；readiness/gate 状态如实', async () => {
  const r = await request('GET', handle.url + '/admin/config/center/capi', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.settings.track_mock, true, '缺省 mock');
  assert.ok(d.settings.meta.has_token === false);
  assert.ok(!JSON.stringify(r.body).includes('EAAG'), '响应无 token 明文');
  // 事件白名单：七事件 + FirstOpen 主转化标记
  assert.ok(d.events.FirstOpen && d.events.FirstOpen.primary === true, 'FirstOpen 主转化标记');
  assert.ok(d.events.Purchase && typeof d.events.Purchase.on === 'boolean');
  // gate 状态：track_mock=true → G3 PENDING 如实
  assert.strictEqual(d.gate.G3.state, 'PENDING');
  assert.ok(String(d.gate.G3.reason).includes('track_mock'), 'G3 原因指向 mock 态');
});

test('P11 (b) 保存：token 空值保旧、新 token 落库不回显；editor 只读 403', async () => {
  const base = handle.url;
  // editor 保存拒绝
  const e1 = await request('POST', base + '/admin/config/center/capi', { token: editorToken, body: { track_mock: false } });
  assert.strictEqual(e1.body.code, 403, 'editor 无 update 权限');
  // 保存 token + 关 mock
  const ok = await request('POST', base + '/admin/config/center/capi', { token: superToken, body: { track_mock: false, meta: { pixel_id: '111111111111111', access_token: TOKEN } } });
  assert.strictEqual(ok.body.code, 200);
  // 库里存了 token（track_settings 明文存储是既有 M11 形态——本卡断言不回显而非改存储）
  const row = JSON.parse(handle.db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get().value);
  assert.strictEqual(row.meta.access_token, TOKEN);
  assert.strictEqual(row.track_mock, false);
  // 再 GET：token 变掩码
  const r2 = await request('GET', base + '/admin/config/center/capi', { token: superToken });
  assert.strictEqual(r2.body.data.settings.meta.has_token, true);
  assert.ok(!JSON.stringify(r2.body).includes(TOKEN), 'GET 不回显新 token');
  // 空值保旧：只发 pixel_id 不发 token → token 不丢
  const ok2 = await request('POST', base + '/admin/config/center/capi', { token: superToken, body: { meta: { pixel_id: '222222222222222' } } });
  assert.strictEqual(ok2.body.code, 200);
  const row2 = JSON.parse(handle.db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get().value);
  assert.strictEqual(row2.meta.access_token, TOKEN, 'token 保留');
  assert.strictEqual(row2.meta.pixel_id, '222222222222222');
});

test('P11 (c) 事件白名单：白名单外事件名保存被拒；FirstOpen 不可 off', async () => {
  const base = handle.url;
  const bad = await request('POST', base + '/admin/config/center/capi', { token: superToken, body: { events: { EvilEvent: { on: true } } } });
  assert.strictEqual(bad.body.code, 422, '白名单外事件拒');
  assert.ok(String(bad.body.msg).includes('ERR_EVENT_NOT_ALLOWED'));
  const off = await request('POST', base + '/admin/config/center/capi', { token: superToken, body: { events: { FirstOpen: { on: false } } } });
  assert.strictEqual(off.body.code, 422, 'FirstOpen 不可 off');
  assert.ok(String(off.body.msg).includes('ERR_PRIMARY_EVENT'));
  // 合法：Purchase 开关
  const ok = await request('POST', base + '/admin/config/center/capi', { token: superToken, body: { events: { Purchase: { on: false } } } });
  assert.strictEqual(ok.body.code, 200);
  const row = JSON.parse(handle.db.prepare("SELECT value FROM track_settings WHERE key = 'capi'").get().value);
  assert.strictEqual(row.events.Purchase.on, false);
  assert.strictEqual(row.events.FirstOpen.on, true, 'FirstOpen 恒 on');
});

test('P11 (d) 真实外发确认：关 track_mock 且凭证齐后 gate 状态变 READY（授权仍缺 → 不得 AUTHORIZED）', async () => {
  const base = handle.url;
  // 当前：token 已存、track_mock=false（(b) 已关）
  const r = await request('GET', base + '/admin/config/center/capi', { token: superToken });
  const g = r.body.data.gate.G3;
  assert.notStrictEqual(g.state, 'PENDING', '凭证齐 + mock 关 → 不再 PENDING');
  assert.notStrictEqual(g.state, 'AUTHORIZED', '无用户手签授权 → 不得 AUTHORIZED');
  assert.strictEqual(g.state, 'READY');
  assert.ok(String(g.next || '').includes('gate-authorizations'), '下一步指向手签授权');
});

test('P11 (e) G-83 双向：审计与响应面扫描——本卡全部响应不含 token 明文的断言逻辑对错样本有效', async () => {
  // 对错样本：含 TOKEN 的字符串必须被 contains 断言报出
  assert.throws(() => { assert.ok(!JSON.stringify({ v: TOKEN }).includes(TOKEN)); }, { name: 'AssertionError' });
});

test('P11 清理', async () => { await stopApp(handle); });
