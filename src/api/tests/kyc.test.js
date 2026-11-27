// LOOP-K N14/N15 专项行为测试：KYC 提交/审核/影像私有访问（G-41）——真实调用 cashout.js 的 /api/user/kyc 与 admin-mx.js 的 /kyc/*
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n14-fix-'));
process.env.MX_DB_PATH = path.join(TMP, 'fix.db');
process.env.JWT_SECRET = 'kyc-fix-test-secret-16+;';
process.env.KYC_PRIVATE_DIR = path.join(TMP, 'private-kyc');
try { fs.mkdirSync(process.env.KYC_PRIVATE_DIR, { recursive: true }); } catch { /* 已有 */ }

const { startApp, stopApp, signMember, signAdmin, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N14/N15-fix KYC：提交 pending→审核通过；驳回缺理由 422；重复提交 409；影像仅管理员可读且写审计；状态机门槛出金 423', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const member = signMember(9001, process.env.JWT_SECRET);
    const admin = signAdmin(1, process.env.JWT_SECRET);

    // 提交
    const sub = await request('POST', base + '/api/user/kyc', { token: member, body: { doc_type: 'INE', full_name: 'Juan Pérez', image_base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64') } });
    assert.strictEqual(sub.body.code, 200, '提交 200：' + JSON.stringify(sub.body).slice(0, 100));
    assert.strictEqual(sub.body.data.status, 'pending', '提交后 pending');
    const row = db.prepare('SELECT * FROM mx_kyc WHERE member_id = 9001').get();
    assert.ok(row.id_image_url, '影像引用列已写（id_image_url）');
    assert.ok(!String(row.id_image_url).includes('/uploads'), '影像不落公开 uploads');
    const stored = path.join(process.env.KYC_PRIVATE_DIR, row.id_image_url);
    assert.ok(fs.existsSync(stored), '影像存放在私有目录');
    // 重复提交 409
    const sub2 = await request('POST', base + '/api/user/kyc', { token: member, body: { doc_type: 'INE', full_name: 'Juan', image_base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64') } });
    assert.strictEqual(sub2.body.code, 409, 'pending 期间重复提交 409');
    // 驳回缺理由 422
    const rej0 = await request('POST', base + '/admin/kyc/9001/review', { token: admin, body: { decision: 'rejected' } });
    assert.strictEqual(rej0.body.code, 422, '驳回缺理由 422');
    // 审核通过
    const auditBefore = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    const ok = await request('POST', base + '/admin/kyc/9001/review', { token: admin, body: { decision: 'approved' } });
    assert.strictEqual(ok.body.code, 200, '审核通过 200');
    assert.strictEqual(db.prepare('SELECT status FROM mx_kyc WHERE member_id = 9001').get().status, 'approved');
    // 影像读取：管理员可读 + 审计
    const img = await request('GET', base + '/admin/kyc/9001/image', { token: admin });
    assert.strictEqual(img.status, 200, '管理员可读影像');
    assert.ok(db.prepare('SELECT count(*) c FROM admin_audit_log').get().c > auditBefore, '读影像写审计');
    // 状态门槛：KYC approved 后 423 解除（大额出金不再被身份验证拦）
    db.prepare("UPDATE member SET prize_cash = 300000 WHERE id = 9001").run();
    const co = await request('POST', base + '/api/user/cashout', { token: member, body: { amount_mx: 250000, clabe: '002180000000000009', clabe_name: 'Juan' } });
    assert.notStrictEqual(co.body.code, 423, 'KYC 通过后大额出金不再 423（实得 ' + co.body.code + '）');
    // 未提交 KYC 的另一会员 → 423
    db.prepare("INSERT INTO member (mobile, password, status, prize_cash) VALUES ('18800007501', 'x', 1, 300000)").run();
    const id2 = db.prepare("SELECT id FROM member WHERE mobile = '18800007501'").get().id;
    const m2 = signMember(id2, process.env.JWT_SECRET);
    const co2 = await request('POST', base + '/api/user/cashout', { token: m2, body: { amount_mx: 250000, clabe: '002180000000000009', clabe_name: 'X' } });
    assert.strictEqual(co2.body.code, 423, '未验证会员大额出金 423 指引验证页');
    t.diagnostic('KYC 提交/审核/影像/423 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});

// ===== LOOP-L L42：KYC 后台审核流程增量 =====
test('L42 KYC 审核增量：队列分页筛选、无 token 401、并发审核（第二次 409）、L41 新列流转、MxKycReview 页面引用', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-l42.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const admin = signAdmin(1, process.env.JWT_SECRET);
    // 两个会员提交
    db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9002, '18800000002', 'x', 1)").run();
    db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9003, '18800000003', 'x', 1)").run();
    const img = Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64');
    for (const m of [9001, 9002]) {
      const r = await request('POST', base + '/api/user/kyc', { token: signMember(m, process.env.JWT_SECRET), body: { doc_type: 'INE', full_name: 'User ' + m, image_base64: img } });
      assert.strictEqual(r.body.code, 200, m + ' 提交');
    }
    // 队列（pending 筛选）
    const q = await request('GET', base + '/admin/kyc/queue?status=pending', { token: admin });
    assert.strictEqual(q.body.code, 200);
    const ids = (q.body.data.items || []).map((x) => x.member_id);
    assert.ok(ids.includes(9001) && ids.includes(9002), 'pending 队列含两会员');
    // 无 token 401
    const noAuth = await fetch(base + '/admin/kyc/queue');
    assert.strictEqual(noAuth.status, 401, '无 token 401');
    // 并发审核：第一次 approved 成功；第二次（同单已 approved）→ 409 ERR_KYC_STATE
    const r1 = await request('POST', base + '/admin/kyc/9001/review', { token: admin, body: { decision: 'approved' } });
    assert.strictEqual(r1.body.code, 200);
    const r2 = await request('POST', base + '/admin/kyc/9001/review', { token: admin, body: { decision: 'approved' } });
    assert.strictEqual(r2.body.code, 409, '并发/重复审核 409');
    // L41 新列：9002 驳回 → rejection_count=1 + retention_until 落列 + 驳回理由必填
    const rej = await request('POST', base + '/admin/kyc/9002/review', { token: admin, body: { decision: 'rejected' } });
    assert.strictEqual(rej.body.code, 422, '驳回缺理由 422');
    const rej2 = await request('POST', base + '/admin/kyc/9002/review', { token: admin, body: { decision: 'rejected', reason: 'documento ilegible' } });
    assert.strictEqual(rej2.body.code, 200);
    const row = db.prepare('SELECT rejection_count, retention_until, status FROM mx_kyc WHERE member_id = 9002').get();
    assert.strictEqual(row.rejection_count, 1, '驳回计数');
    assert.ok(row.retention_until && row.retention_until.startsWith('20'), '保留期限落列');
    assert.strictEqual(row.status, 'rejected');
    // 出金阈值状态更新：9001 approved 后可过 KYC 门槛（金额≥200000 不再 423）
    const m1 = signMember(9001, process.env.JWT_SECRET);
    const quote = await request('POST', base + '/api/user/cashout', { token: m1, body: { amount_mx: 200000, clabe: '002180000000000009', clabe_name: 'U1' } });
    assert.notStrictEqual(quote.body.code, 423, 'approved 后大额出金不再 KYC_REQUIRED（实际 ' + JSON.stringify(quote.body).slice(0, 80) + '）');
    // 页面引用
    const vuePath = path.join(API_DIR_L42(), '..', 'admin', 'src', 'views', 'mx', 'MxKycReview.vue');
    assert.ok(fs.existsSync(vuePath), 'MxKycReview.vue 存在');
    function API_DIR_L42() { return path.resolve(__dirname, '..'); }
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-l42.db')); } catch { /* 清理 */ } }
});
