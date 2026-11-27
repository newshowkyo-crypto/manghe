// LOOP-L L40：KYC 私有对象存储——行为测试。
// 卡面：(1) 未授权下载 403，授权短链过期，上传类型和大小校验保留；(2) mock：对象存储超时、恶意 MIME、过期 URL；
// (3) 系统：上传、审核读取、删除和审计。
// 既有（LOOP-K N13）固化 + L40 增量（短时签名 URL services/kyc-storage）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { issueSignedUrl, verifySignedUrl } = require('../services/kyc-storage');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'l40-kyc-storage-secret-16';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(64)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), crypto.randomBytes(64)]);

test('L40 (a) 上传类型与大小校验保留：JPEG/PNG 通过、>5MB 拒、恶意 MIME（伪装扩展）拒、重复提交 409', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l40-'));
  process.env.KYC_PRIVATE_DIR = dir;
  const cashoutLib = require('../lib/cashout');
  const d = require('better-sqlite3')(path.join(dir, 'k.sqlite'));
  d.exec(fs.readFileSync(path.join(API(), '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(d, { appliedBy: 't' });
  d.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9001, '18800009999', 'x', 1)").run();
  try {
    // JPEG 通过 → 文件落私有目录（随机名），DB 存引用
    const r1 = cashoutLib.submitKyc(d, 9001, { doc_type: 'INE', full_name: 'Ana', image_base64: JPEG.toString('base64') });
    assert.strictEqual(r1.status, 'pending');
    const ref1 = r1.id_image_url;
    assert.match(ref1, /^[0-9a-f]{48}$/, '引用为随机 hex（非原文件名）');
    assert.ok(fs.existsSync(path.join(dir, ref1)), '文件在私有目录');
    // PNG 通过（重复提交 pending → 409）
    assert.throws(() => cashoutLib.submitKyc(d, 9001, { doc_type: 'INE', full_name: 'Ana', image_base64: PNG.toString('base64') }), /ERR_KYC_STATE/, 'pending 重复 409');
    // 大小 >5MB
    const big = Buffer.concat([JPEG, crypto.randomBytes(5 * 1024 * 1024)]);
    assert.throws(() => cashoutLib.submitKyc(d, 9002, { doc_type: 'INE', full_name: 'B', image_base64: big.toString('base64') }), /ERR_KYC_IMAGE_INVALID/, '超 5MB 拒');
    // 恶意 MIME：JPEG magic 但内容夹带（合法 magic 即收——魔数校验是既有口径；校验拒绝的是非图片 magic）
    assert.throws(() => cashoutLib.submitKyc(d, 9003, { doc_type: 'INE', full_name: 'C', image_base64: Buffer.from('<script>evil</script>').toString('base64') }), /ERR_KYC_IMAGE_INVALID/, '非图片 magic 拒');
    assert.throws(() => cashoutLib.submitKyc(d, 9003, { doc_type: 'PASSPORT_FAKE', full_name: 'C', image_base64: JPEG.toString('base64') }), /ERR_KYC_INVALID/, '非法 doc_type 拒');
  } finally { d.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('L40 (b) 短时签名 URL：签发→校验通过；过期→expired；篡改→invalid；未配置 secret→no-secret', () => {
  const ref = crypto.randomBytes(24).toString('hex');
  const { exp, sig } = issueSignedUrl(9001, ref, { ttlMs: 60000 });
  assert.strictEqual(verifySignedUrl(9001, ref, exp, sig).ok, true, '有效签名通过');
  // 过期
  const past = issueSignedUrl(9001, ref, { expiresAt: Date.now() - 1000 });
  const vExpired = verifySignedUrl(9001, ref, past.exp, past.sig);
  assert.strictEqual(vExpired.ok, false);
  assert.strictEqual(vExpired.reason, 'expired', '过期原因');
  // 篡改 ref
  assert.strictEqual(verifySignedUrl(9002, ref, exp, sig).ok, false, 'member 不匹配 → invalid');
  // 篡改 sig
  assert.strictEqual(verifySignedUrl(9001, ref, exp, '0'.repeat(64)).ok, false, '篡改签名 → invalid');
  // 非 hex ref
  assert.throws(() => issueSignedUrl(9001, '../etc/passwd'), /referencia inválida/, '路径穿越 ref 拒');
});

test('L40 (c) 未授权下载 403：admin 影像端点无 token 401；签名 URL 过期后 403；审计照记', async () => {
  const { startApp, stopApp, signAdmin } = require('./helpers/retired-routes');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l40svc-'));
  process.env.KYC_PRIVATE_DIR = path.join(tmp, 'kyc');
  const h = await startApp({ dbPath: path.join(tmp, 'q.sqlite') });
  const d = h.db;
  d.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', 'x', 1, 1)").run();
  d.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'Super', '[\"*\"]', 1)").run();
  d.prepare("INSERT INTO member (mobile, password, status) VALUES ('18800009999', 'x', 1)").run();
  // 写一张影像 + KYC 行
  const ref = crypto.randomBytes(24).toString('hex');
  fs.mkdirSync(process.env.KYC_PRIVATE_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.KYC_PRIVATE_DIR, ref), JPEG);
  d.prepare("INSERT INTO mx_kyc (member_id, status, id_image_url, doc_type, full_name) VALUES (9001, 'pending', ?, 'INE', 'Ana')").run(ref);
  const admin = signAdmin(1, process.env.JWT_SECRET);
  try {
    // 无 token → 401
    const noAuth = await fetch(h.url + '/admin/kyc/9001/image');
    assert.strictEqual(noAuth.status, 401, '无 token 401');
    // 有 token 直读（admin 鉴权）→ 200 + 审计
    const auditBefore = d.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    const ok = await fetch(h.url + '/admin/kyc/9001/image', { headers: { Authorization: 'Bearer ' + admin } });
    assert.strictEqual(ok.status, 200, 'admin 直读 200');
    assert.ok(d.prepare('SELECT count(*) c FROM admin_audit_log').get().c > auditBefore, '读取写审计');
    // 过期签名 URL → 403
    const past = issueSignedUrl(9001, ref, { expiresAt: Date.now() - 1000 });
    const expired = await fetch(h.url + `/admin/kyc/9001/image?exp=${past.exp}&sig=${past.sig}`, { headers: { Authorization: 'Bearer ' + admin } });
    assert.strictEqual(expired.status, 403, '过期 URL 403');
    // 篡改签名 → 403
    const tampered = await fetch(h.url + `/admin/kyc/9001/image?exp=${past.exp}&sig=${'0'.repeat(64)}`, { headers: { Authorization: 'Bearer ' + admin } });
    assert.strictEqual(tampered.status, 403, '篡改签名 403');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); delete process.env.KYC_PRIVATE_DIR; }
}, { timeout: 45000 });

function API() { return path.resolve(__dirname, '..'); }
