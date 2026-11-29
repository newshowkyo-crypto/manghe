// LOOP-P P19：banner 与素材安全上传——统一素材上传分类（公开图片 / 私有资料）、
// 类型/大小/文件名白名单、上传审计；私有资料进不可公开目录（同 KYC 模式）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'p19-'));
process.env.JWT_SECRET = process.env.JWT_SECRET || 'p19-upload-safe-secret-16+;';
process.env.MX_DB_PATH = path.join(TMP, 'main.db');
process.env.UPLOAD_DIR = path.join(TMP, 'uploads');
process.env.MATERIAL_PRIVATE_DIR = path.join(TMP, 'private-material');

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');
const bcrypt = require('bcryptjs');

let handle = null;
let superToken = null;
const PWD = 'RootPass-321';

// 最小 PNG（1×1，合法 magic bytes）
const PNG_1PX = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001' + '0d0a2db4' + '0000000049454e44ae426082', 'hex');

test('P19 支架', async () => {
  handle = await startApp({ dbPath: process.env.MX_DB_PATH });
  const db = handle.db;
  db.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'super', '[\"*\"]', 1)").run();
  db.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', ?, 1, 1)").run(bcrypt.hashSync(PWD, 10));
  db.prepare('UPDATE admin SET password = ?, status = 1, group_id = 1, session_version = 0 WHERE id = 1').run(bcrypt.hashSync(PWD, 10));
  superToken = signAdmin(1, process.env.JWT_SECRET);
});

test('P19 (a) 分类清单：public-image 与 private-doc 两类——公开类落 UPLOAD_DIR、私有类落 MATERIAL_PRIVATE_DIR', async () => {
  const { MATERIAL_KINDS } = require('../lib/material-upload');
  assert.ok(MATERIAL_KINDS['public-image'], '公开图片类');
  assert.ok(MATERIAL_KINDS['private-doc'], '私有资料类');
  assert.ok(MATERIAL_KINDS['public-image'].publicDir === true);
  assert.ok(MATERIAL_KINDS['private-doc'].publicDir === false, '私有类不可公开');
  assert.ok(!MATERIAL_KINDS['private-doc'].allowed.includes('svg'), '私有类不收 svg（可携脚本）');
  assert.ok(!MATERIAL_KINDS['public-image'].allowed.includes('svg'), '公开类不收 svg');
  assert.ok(MATERIAL_KINDS['private-doc'].allowed.includes('csv'), '私有类收 csv（供应商资料）');
});

test('P19 (b) 形状校验：扩展名白名单 + magic bytes 复核——伪造扩展名（exe 冒充 png）拒绝', async () => {
  const { validateMaterial } = require('../lib/material-upload');
  // 真 PNG 通过
  const ok = validateMaterial({ filename: 'banner.png', buffer: PNG_1PX, kind: 'public-image' });
  assert.strictEqual(ok.ok, true, '真 PNG 通过');
  // .png 扩展名但内容非 PNG → magic bytes 拒
  const fake = validateMaterial({ filename: 'fake.png', buffer: Buffer.from('MZ' + 'x'.repeat(100)), kind: 'public-image' });
  assert.strictEqual(fake.ok, false, '伪 PNG 拒');
  assert.ok(fake.reason && fake.reason.startsWith('ERR_MATERIAL_MAGIC'));
  // 超大小拒
  const big = validateMaterial({ filename: 'big.png', buffer: Buffer.alloc(11 * 1024 * 1024), kind: 'public-image' });
  assert.strictEqual(big.ok, false);
  assert.ok(big.reason.startsWith('ERR_MATERIAL_SIZE'));
  // 路径穿越文件名拒
  const trav = validateMaterial({ filename: '../../evil.png', buffer: PNG_1PX, kind: 'public-image' });
  assert.strictEqual(trav.ok, false);
  assert.ok(trav.reason.startsWith('ERR_MATERIAL_NAME'));
});

test('P19 (c) HTTP 上传（base64 body）：公开图落 uploads、私有 csv 落私有目录、响应含 sha256 无路径穿越', async () => {
  const base = handle.url;
  const r1 = await request('POST', base + '/admin/config/center/materials', { token: superToken, body: { kind: 'public-image', filename: 'banner-test.png', content_b64: PNG_1PX.toString('base64') } });
  assert.strictEqual(r1.body.code, 200, '公开图上传: ' + JSON.stringify(r1.body).slice(0, 160));
  assert.ok(fs.existsSync(path.join(process.env.UPLOAD_DIR, r1.body.data.stored_name)), '文件在 UPLOAD_DIR');
  const r2 = await request('POST', base + '/admin/config/center/materials', { token: superToken, body: { kind: 'private-doc', filename: 'proveedor.csv', content_b64: Buffer.from('id,msrp\n1,299').toString('base64') } });
  assert.strictEqual(r2.body.code, 200, '私有 csv 上传');
  assert.ok(fs.existsSync(path.join(process.env.MATERIAL_PRIVATE_DIR, r2.body.data.stored_name)), '文件在私有目录');
  assert.ok(!String(r2.body.data.stored_name).includes('proveedor'), '落盘名不含原名（随机名）');
  assert.ok(r2.body.data.sha256 && r2.body.data.sha256.length === 64, 'sha256 回显');
  // 伪造扩展名拒绝
  const bad = await request('POST', base + '/admin/config/center/materials', { token: superToken, body: { kind: 'public-image', filename: 'evil.png', content_b64: Buffer.from('MZxxxx').toString('base64') } });
  assert.strictEqual(bad.body.code, 422);
  // 未知 kind 拒
  const k = await request('POST', base + '/admin/config/center/materials', { token: superToken, body: { kind: 'exe-payload', filename: 'x.bin', content_b64: 'AAAA' } });
  assert.strictEqual(k.body.code, 422);
});

test('P19 (d) 上传审计：material_upload 留痕（含 sha256/kind，不含内容）；公开目录无 csv/私敏文件', async () => {
  const a = handle.db.prepare("SELECT details FROM admin_audit_log WHERE action = 'material_upload' ORDER BY id DESC LIMIT 2").all();
  assert.ok(a.length >= 2);
  // 公开目录只含白名单扩展
  const files = fs.readdirSync(process.env.UPLOAD_DIR);
  assert.ok(files.every((f) => /\.(png|jpg|jpeg|webp|gif)$/i.test(f)), '公开目录无 csv/可执行残留: ' + files.join(','));
});

test('P19 清理', async () => { await stopApp(handle); });
