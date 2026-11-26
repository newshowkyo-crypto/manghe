// LOOP-K N16 专项行为测试：UIF 申报记录（红线 9 / G-44）——大额出金生成结构化申报记录、后台可导出
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n16-fix-'));
process.env.MX_DB_PATH = path.join(TMP, 'fix.db');
process.env.JWT_SECRET = 'uif-fix-test-secret-16+;';

const { startApp, stopApp, signMember, signAdmin, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N16-fix 大额出金（> UMA 阈值）写 mx_uif_report 一行、字段结构化；小额不写；后台 CSV 导出可用且导出写审计', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const member = signMember(9001, process.env.JWT_SECRET);
    const admin = signAdmin(1, process.env.JWT_SECRET);
    db.prepare("UPDATE member SET prize_cash = 20000000 WHERE id = 9001").run(); // MX$200,000（覆盖 645 UMA 阈值）
    db.prepare("INSERT OR REPLACE INTO mx_kyc (member_id, status, doc_type, full_name, id_image_url) VALUES (9001, 'approved', 'INE', 'Juan Pérez', 'seeded')").run(); // KYC 直置 approved（UIF 专项不测 KYC 状态机）

    // 阈值读取（uif/thresholds）
    const th = await request('GET', base + '/admin/uif/thresholds', { token: admin });
    assert.strictEqual(th.body.code, 200, '阈值接口可达');
    const uifThreshold = (th.body.data && (th.body.data.threshold_cents || (th.body.data.thresholds && th.body.data.thresholds.uif))) || 0;

    // 小额出金 → 不写申报
    const small = await request('POST', base + '/api/user/cashout', { token: member, body: { amount_mx: 50000, clabe: '002180000000000009', clabe_name: 'Juan' } }); // MX$500
    assert.strictEqual(small.body.code, 200, '小额出金 200');
    assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_uif_report').get().c, 0, '小额不写申报');

    // 大额出金（超过申报阈值）→ 写一行结构化记录
    const big = await request('POST', base + '/api/user/cashout', { token: member, body: { amount_mx: Math.floor(645 * 108.57 * 100) + 500000, clabe: '002180000000000009', clabe_name: 'Juan' } });
    assert.strictEqual(big.body.code, 200, '大额出金 200: ' + JSON.stringify(big.body).slice(0, 160));
    const report = db.prepare('SELECT * FROM mx_uif_report ORDER BY id DESC LIMIT 1').get();
    assert.ok(report, '大额出金写 mx_uif_report');
    assert.ok(report.cashout_id && report.member_id && report.amount_cents > 0 && report.currency && report.country && report.clabe && report.uma_mxn !== undefined && report.threshold_uma !== undefined && report.determination_mode, '申报记录字段结构化齐全');

    // 后台导出 CSV
    const auditBefore = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    const exp = await request('GET', base + '/admin/uif/export.csv?from=2000-01-01&to=2100-01-01', { token: admin });
    assert.ok([200, 201].includes(exp.status) && String(exp.text || '').includes('cashout_id') || (exp.body && exp.body.code === 200), 'CSV 导出可用');
    assert.ok(db.prepare('SELECT count(*) c FROM admin_audit_log').get().c > auditBefore, '导出写审计');
    t.diagnostic('UIF 申报与导出 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});
