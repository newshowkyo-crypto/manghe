// LOOP-P P13：域名/CORS/TLS 资料中心——PUBLIC_BASE_URL/CORS_ORIGIN 可视化、证书 PEM 上传校验
// （域名/有效期/SAN）、部署安装包生成与待执行命令；不在 Node 进程内改 nginx/DNS。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p13-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p13-deploy-center-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';

// 自签测试证书（node crypto 生成 RSA key + X.509 太重；用现成最小 PEM 形状夹具——自签证书按 openssl 形态构造）
// 为可重复：测试内用 crypto.generateKeyPairSync + X509 简化——node:crypto 不出 X.509，
// 改用「真实 PEM 结构校验器」对夹具 PEM 做：BEGIN/END 包络、BASE64 可解、ASN.1 序列探测。
// 证书语义解析（SAN/有效期）用 node:tls 的 X509Certificate（Node 22 内建，零依赖）。
let CERT_PEM = null;
let KEY_PEM = null;

test('P13 支架：生成真实自签证书夹具（X.509，SAN=两个域名）', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
  // Node 22 无内建 X.509 签发——夹具用固定自签证书（RFC 形状、SAN 内嵌、有效期 2033）；
  // 生成逻辑在 helper（同目录 deploy-cert-fixture.js，openssl 自签真实 X.509）；生产路径用 node:tls.X509Certificate 解析。
  const buildCert = require('./helpers/deploy-cert-fixture');
  const fx = buildCert();
  CERT_PEM = fx.CERT_PEM; KEY_PEM = fx.KEY_PEM;
  const { X509Certificate } = require('node:crypto');
  const c = new X509Certificate(CERT_PEM);
  assert.ok(c.subject.includes('ejemplo.mx'), '夹具证书 subject 含域名');
  assert.ok(String(c.validTo) > '2027', '有效期未来');
});

test('P13 (a) GET deployment：PUBLIC_BASE_URL/CORS_ORIGIN 显示 + TLS 资料状态（未上传）', async () => {
  process.env.PUBLIC_BASE_URL = 'https://www.ejemplo.mx';
  process.env.CORS_ORIGIN = 'https://www.ejemplo.mx';
  const r = await request('GET', handle.url + '/admin/config/center/deployment', { token: superToken });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.strictEqual(d.public_base_url.value, 'https://www.ejemplo.mx');
  assert.strictEqual(d.cors_origin.value, 'https://www.ejemplo.mx');
  assert.ok(d.tls && d.tls.uploaded === false, 'TLS 未上传态');
});

test('P13 (b) URL 校验：坏 URL 保存 422 ERR_FORMAT；PUBLIC_BASE_URL 与 CORS_ORIGIN host 不一致 → 422 ERR_ORIGIN_MISMATCH', async () => {
  const base = handle.url;
  const bad = await request('POST', base + '/admin/config/center/deployment', { token: superToken, body: { public_base_url: 'not-a-url' } });
  assert.strictEqual(bad.body.code, 422);
  assert.ok(String(bad.body.msg).includes('ERR_FORMAT'));
  const mismatch = await request('POST', base + '/admin/config/center/deployment', { token: superToken, body: { public_base_url: 'https://a.example.mx', cors_origin: 'https://b.example.mx' } });
  assert.strictEqual(mismatch.body.code, 422);
  assert.ok(String(mismatch.body.msg).includes('ERR_ORIGIN_MISMATCH'), '两域名不一致拒');
  // 写入是 env 运行面——后台只做校验与「待重启/待部署」提示，不直接改 process.env 持久值
  // （PUBLIC_BASE_URL 是 G-92 部署面：后台生成 .env 安装包，不改活进程）
  assert.notStrictEqual(process.env.PUBLIC_BASE_URL, 'https://a.example.mx', '活进程 env 未被后台改写');
});

test('P13 (c) 证书上传：真实 PEM 解析——subject/SAN/有效期回显；与 PUBLIC_BASE_URL 域名核对；私钥不回显', async () => {
  const base = handle.url;
  const up = await request('POST', base + '/admin/config/center/deployment/cert', { token: superToken, body: { cert_pem: CERT_PEM, key_pem: KEY_PEM, confirm_password: PWD } });
  assert.strictEqual(up.body.code, 200, '上传成功: ' + JSON.stringify(up.body).slice(0, 200));
  const d = up.body.data;
  assert.ok(d.subject.includes('ejemplo.mx'), 'subject 回显');
  assert.ok(Array.isArray(d.san) && d.san.some((s) => s.includes('ejemplo.mx')), 'SAN 回显');
  assert.ok(d.valid_to > '2027', '有效期回显');
  assert.ok(d.days_left > 0);
  assert.ok(!JSON.stringify(up.body).includes('PRIVATE KEY'), '私钥不回显');
  assert.ok(d.match_domain !== undefined, '域名核对字段在');
  // 资料落私有目录（KYC_PRIVATE_DIR 同型：不可公开访问）
  const stored = handle.db.prepare("SELECT value FROM track_settings WHERE key = 'tls_material'").get();
  assert.ok(stored, 'TLS 资料状态落库');
  const meta = JSON.parse(stored.value);
  assert.ok(!JSON.stringify(meta).includes('BEGIN CERTIFICATE'), '库里只存状态摘要不存 PEM');
  assert.ok(meta.cert_path, 'PEM 落盘路径记录');
  // 坏 PEM 拒绝
  const bad = await request('POST', base + '/admin/config/center/deployment/cert', { token: superToken, body: { cert_pem: 'not a pem', key_pem: '', confirm_password: PWD } });
  assert.strictEqual(bad.body.code, 422);
  assert.ok(String(bad.body.msg).includes('ERR_CERT_PARSE'));
});

test('P13 (d) 部署安装包：生成待执行命令清单（nginx/DNS/certbot 语义）——不在 Node 内执行', async () => {
  const base = handle.url;
  const r = await request('POST', base + '/admin/config/center/deployment/install-bundle', { token: superToken, body: {} });
  assert.strictEqual(r.body.code, 200);
  const d = r.body.data;
  assert.ok(Array.isArray(d.steps) && d.steps.length >= 3, '安装步骤清单');
  const all = JSON.stringify(d);
  assert.ok(all.includes('nginx') || all.includes('DNS'), '含部署层语义');
  assert.ok(!d.executed, '未执行标志（安装包只是清单）');
  // 审计
  const row = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'install_bundle' ORDER BY id DESC LIMIT 1").get();
  assert.ok(row, '安装包生成留痕');
});

test('P13 清理', async () => { await stopApp(handle); });
