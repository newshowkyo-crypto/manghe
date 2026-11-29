// LOOP-P P10 (HTTP)：SMS/VAPID/FX 通道端点——真实栈（权限/reauth/键白名单/格式/无明文）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p10-http-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p10-http-channel-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.CONFIG_ENCRYPTION_KEY = 'e'.repeat(64);

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';
const TW = 't'.repeat(32);

test('P10 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
});

test('P10 (f) GET channels：三通道状态（sms=mock 因缺省 provider；push/fx=unconfigured）', async () => {
  const r = await request('GET', handle.url + '/admin/config/center/channels', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const ch = r.body.data.channels;
  assert.strictEqual(ch.sms.mode, 'mock', 'SMS_PROVIDER 缺省 → mock');
  assert.strictEqual(ch.push.mode, 'unconfigured');
  assert.strictEqual(ch.fx.mode, 'unconfigured');
});

test('P10 (g) channels/save：外部键 422；坏格式 422（SID 形状）；合法值落 vault 且响应只有掩码', async () => {
  const base = handle.url;
  const bad1 = await request('POST', base + '/admin/config/center/channels/save', { token: superToken, body: { channel: 'sms', values: { SMS_TWILIO_FROM: '+52 55 1234 5678', ROGUE_KEY: 'x' }, confirm_password: PWD } });
  assert.strictEqual(bad1.body.code, 422, '外部键拒');
  assert.ok(String(bad1.body.msg).includes('ERR_KEY_NOT_IN_CHANNEL'));
  const bad2 = await request('POST', base + '/admin/config/center/channels/save', { token: superToken, body: { channel: 'sms', values: { SMS_TWILIO_ACCOUNT_SID: 'XX-bad-sid', SMS_TWILIO_AUTH_TOKEN: TW, SMS_TWILIO_FROM: '+52' }, confirm_password: PWD } });
  assert.strictEqual(bad2.body.code, 422, '坏 SID 拒');
  assert.ok(String(bad2.body.msg).includes('ERR_FORMAT'));
  const ok = await request('POST', base + '/admin/config/center/channels/save', { token: superToken, body: { channel: 'sms', values: { SMS_TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32), SMS_TWILIO_AUTH_TOKEN: TW, SMS_TWILIO_FROM: '+52 55 1234 5678' }, confirm_password: PWD } });
  assert.strictEqual(ok.body.code, 200);
  for (const s of ok.body.data.saved) {
    assert.ok(!JSON.stringify(s).includes(TW), '响应无明文');
    assert.ok(s.masked);
  }
  assert.strictEqual(handle.db.prepare("SELECT COUNT(*) c FROM config_vault WHERE key = 'SMS_TWILIO_AUTH_TOKEN'").get().c, 1);
});

test('P10 (h) dry-run 端点：twilio 路由 + 凭证齐 → ok=true mode real；生产 mock 拒绝', async () => {
  const base = handle.url;
  process.env.SMS_PROVIDER = 'twilio';
  const dr = await request('POST', base + '/admin/config/center/channels/dry-run', { token: superToken, body: { channel: 'sms' } });
  assert.strictEqual(dr.body.data.ok, true, 'twilio + 三件齐 → ok');
  delete process.env.SMS_PROVIDER;
  // 生产 mock 闸（不落库，纯 env 判定）
  const savedEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  process.env.SMS_PROVIDER = 'mock';
  const dr2 = await request('POST', base + '/admin/config/center/channels/dry-run', { token: superToken, body: { channel: 'sms' } });
  assert.strictEqual(dr2.body.data.ok, false);
  assert.ok(dr2.body.data.errors.some((e) => e.code === 'ERR_MOCK_IN_PROD'));
  process.env.NODE_ENV = savedEnv;
  delete process.env.SMS_PROVIDER;
});

test('P10 (i) VAPID 保存走 push 通道：两件落 vault、channel_save 审计留痕无明文', async () => {
  const base = handle.url;
  const ok = await request('POST', base + '/admin/config/center/channels/save', { token: superToken, body: { channel: 'push', values: { VAPID_PUBLIC_KEY: 'B'.repeat(88), VAPID_PRIVATE_KEY: 'v'.repeat(43) }, confirm_password: PWD } });
  assert.strictEqual(ok.body.code, 200);
  assert.strictEqual(ok.body.data.saved.length, 2);
  const r = await request('GET', base + '/admin/config/center/channels', { token: superToken });
  assert.strictEqual(r.body.data.channels.push.mode, 'real', 'VAPID 齐后 push=real');
  const row = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'channel_save' ORDER BY id DESC LIMIT 1").get();
  assert.ok(row, 'channel_save 审计');
  assert.ok(!String(row.details).includes('v'.repeat(43)), '审计无明文');
});

test('P10 清理', async () => { await stopApp(handle); });
