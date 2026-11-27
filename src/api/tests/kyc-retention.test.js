// LOOP-L L43：KYC 留存、删除与审计——行为测试。
// 卡面：(1) 到期删除、保留例外、审计完整性；(2) mock：删除失败、时钟边界、重复 job；
// (3) 系统：临时对象存储和数据库全流程。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l43-retention-secret-16';
const runRetentionScan = require('../jobs/kyc-retention');

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(16)]);

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l43-'));
  const db = new Database(path.join(dir, 'k.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
  db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9001, '18800009999', 'x', 1)").run();
  db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9002, '18800000002', 'x', 1)").run();
  db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9003, '18800000003', 'x', 1)").run();
  const kycDir = path.join(dir, 'kyc');
  fs.mkdirSync(kycDir, { recursive: true });
  process.env.KYC_PRIVATE_DIR = kycDir;
  return { db, dir, kycDir, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); delete process.env.KYC_PRIVATE_DIR; } };
}

function seedKyc(db, memberId, { status, retentionUntil, withFile = true }) {
  const ref = crypto.randomBytes(24).toString('hex');
  if (withFile) fs.writeFileSync(path.join(process.env.KYC_PRIVATE_DIR, ref), JPEG);
  db.prepare('INSERT INTO mx_kyc (member_id, status, id_image_url, full_name, retention_until) VALUES (?, ?, ?, ?, ?)')
    .run(memberId, status, ref, 'User ' + memberId, retentionUntil || null); // withFile=false：DB 有引用但文件缺失（容错场景）
  return ref;
}

test('L43 (a) 到期删除：rejected 且 retention_until 到期 → 影像文件删除 + DB 引用清空 + 审计行；approved/pending 保留例外', () => {
  const { db, kycDir, cleanup } = makeDb();
  try {
    const refDue = seedKyc(db, 9001, { status: 'rejected', retentionUntil: '2020-01-01 00:00:00' });       // 到期
    const refNotDue = seedKyc(db, 9002, { status: 'rejected', retentionUntil: '2099-01-01 00:00:00' });   // 未到期
    const refApproved = seedKyc(db, 9003, { status: 'approved', retentionUntil: null });                   // 保留例外
    const auditBefore = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    const r = runRetentionScan(db);
    assert.strictEqual(r.deleted, 1, '恰删 1（到期单）');
    assert.ok(!fs.existsSync(path.join(kycDir, refDue)), '到期影像文件已删除');
    assert.strictEqual(db.prepare('SELECT id_image_url FROM mx_kyc WHERE member_id=9001').get().id_image_url, null, 'DB 引用清空');
    assert.ok(fs.existsSync(path.join(kycDir, refNotDue)), '未到期保留');
    assert.strictEqual(db.prepare('SELECT id_image_url FROM mx_kyc WHERE member_id=9002').get().id_image_url, refNotDue, '未到期引用不变');
    assert.ok(fs.existsSync(path.join(kycDir, refApproved)), 'approved 保留例外');
    const auditAfter = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    assert.strictEqual(auditAfter - auditBefore, 1, '审计恰一行');
    const audit = db.prepare("SELECT admin_username, action, resource_id FROM admin_audit_log WHERE action='kyc_retention_delete'").get();
    assert.strictEqual(audit.admin_username, 'system/retention-job', '审计 actor=system/retention-job');
    assert.strictEqual(audit.resource_id, '9001', '审计对象 id');
  } finally { cleanup(); }
});

test('L43 (b) mock：时钟边界（retention_until 当秒到期即删）、重复 job 幂等、文件缺失容错（仍清 DB 引用）', () => {
  const { db, kycDir, cleanup } = makeDb();
  try {
    // 时钟边界：retention_until 恰为 now（<= 判定）
    const now = new Date();
    const nowStr = now.toISOString().slice(0, 19).replace('T', ' ');
    const refEdge = seedKyc(db, 9001, { status: 'rejected', retentionUntil: nowStr });
    let r = runRetentionScan(db, { now });
    assert.strictEqual(r.deleted, 1, '边界（<=）删除');
    assert.ok(!fs.existsSync(path.join(kycDir, refEdge)));
    // 重复 job：已清引用 → scanned 0
    r = runRetentionScan(db);
    assert.strictEqual(r.scanned, 0, '重复 job 幂等');
    // 文件缺失容错：DB 有引用但文件没了 → 仍清引用
    const refMissing = seedKyc(db, 9003, { status: 'rejected', retentionUntil: '2020-01-01 00:00:00', withFile: false });
    r = runRetentionScan(db);
    assert.strictEqual(r.deleted, 1, '缺失文件仍清 DB 引用');
    assert.strictEqual(db.prepare('SELECT id_image_url FROM mx_kyc WHERE member_id=9003').get().id_image_url, null);
  } finally { cleanup(); }
});

test('L43 (c) 输出不含影像内容：deletedRows 只含 hash 前缀引用与时间；直接运行无 MX_DB_PATH → 90', async () => {
  const { db, cleanup } = makeDb();
  try {
    seedKyc(db, 9001, { status: 'rejected', retentionUntil: '2020-01-01 00:00:00' });
    const r = runRetentionScan(db);
    const serialized = JSON.stringify(r);
    assert.ok(!serialized.includes(JPEG.toString('base64')), '输出不含影像 base64');
    assert.ok(r.deletedRows.every((d) => d.ref === null || /\…$/.test(d.ref) || d.ref.length <= 10), 'ref 只含前缀');
  } finally { cleanup(); }
  // G-90：直接运行无 MX_DB_PATH → 90
  const { spawnSync } = require('child_process');
  const r = spawnSync(process.execPath, [path.join(API, 'jobs', 'kyc-retention.js')], { encoding: 'utf8', env: { ...process.env, MX_DB_PATH: '' } });
  assert.strictEqual(r.status, 90, '无 MX_DB_PATH → 90');
});
