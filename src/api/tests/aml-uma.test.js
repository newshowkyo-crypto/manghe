// LOOP-L L44：AML/UMA 配置与申报——行为测试（真实 API，沙箱挂载）。
// 卡面：(1) 阈值边界、风险标记、人工解除和导出；(2) mock：规则服务不可用、重复命中、跨币种；
// (3) 系统：四国配置与出金状态机联动。
// 既有（E13/N16）：AML 国别阈值、UIF 申报生成与 CSV 导出。L44 增量：风险标记（mx_cashout_risk）
// + paid 前闸门（423 ERR_AML_RISK）+ 人工解除端点（aml_resolve，理由必填）。
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { startApp, stopApp, signMember, signAdmin, request } = require('./helpers/retired-routes');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'l44-aml-risk-secret-16';
process.env.RATE_LIMIT_MAX = process.env.RATE_LIMIT_MAX || '10000';

function seed(h) {
  const d = h.db;
  d.prepare("INSERT OR IGNORE INTO admin (id, username, password, status, group_id) VALUES (1, 'root', 'x', 1, 1)").run();
  d.prepare("INSERT OR IGNORE INTO auth_group (id, name, rules, status) VALUES (1, 'Super', '[\"*\"]', 1)").run();
  d.prepare("INSERT INTO member (mobile, password, status) VALUES ('18800009999', 'x', 1)").run();
  d.prepare('UPDATE member SET prize_cash = 0, balance_mx = 0 WHERE id = 9001').run();
  require('../lib/wallet').credit(d, 9001, 50000000, 'prize_cash', 'recycle', 'l44-fixture-baseline');
  d.prepare("INSERT INTO mx_kyc (member_id, status, doc_type, full_name, id_image_url) VALUES (9001, 'approved', 'INE', 'Juan', 'seeded')").run();
  return d;
}

test('L44 (a) 阈值命中 → 风险标记 + paid 闸门 423；人工解除（理由必填）→ paid 放行；解除重复 404；小额无标记', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l44-'));
  const h = await startApp({ dbPath: path.join(tmp, 'a.sqlite') });
  const d = seed(h);
  const member = signMember(9001, process.env.JWT_SECRET);
  const admin = signAdmin(1, process.env.JWT_SECRET);
  try {
    // 大额出金（> UIF 阈值）→ 风险标记
    const big = await request('POST', h.url + '/api/user/cashout', { token: member, body: { amount_mx: Math.floor(645 * 108.57 * 100) + 500000, clabe: '002180000000000009', clabe_name: 'Juan' } });
    assert.strictEqual(big.body.code, 200, '大额出金 200: ' + JSON.stringify(big.body).slice(0, 80));
    const cashoutId = big.body.data.cashout_id;
    const risk = d.prepare('SELECT rule, reason, resolved_at FROM mx_cashout_risk WHERE cashout_id = ?').get(cashoutId);
    assert.ok(risk, '风险标记落库');
    assert.strictEqual(risk.rule, 'uif_threshold');
    assert.strictEqual(risk.resolved_at, null, '未解除');
    // approved 成功 → paid 闸门 423
    const ap = await request('POST', h.url + `/admin/cashout/${cashoutId}/approved`, { token: admin });
    assert.strictEqual(ap.body.code, 200, 'approved 成功');
    const paid = await request('POST', h.url + `/admin/cashout/${cashoutId}/paid`, { token: admin });
    assert.strictEqual(paid.body.code, 423, '闸门 423: ' + JSON.stringify(paid.body).slice(0, 100));
    assert.match(paid.body.msg, /ERR_AML_RISK/);
    // 解除缺理由 → 422
    const noNote = await request('POST', h.url + `/admin/cashout/${cashoutId}/aml_resolve`, { token: admin, body: {} });
    assert.strictEqual(noNote.body.code, 422, '解除理由必填: ' + JSON.stringify(noNote.body).slice(0, 100));
    // 解除成功 → paid 放行
    const resolved = await request('POST', h.url + `/admin/cashout/${cashoutId}/aml_resolve`, { token: admin, body: { note: 'verificado por cumplimiento' } });
    assert.strictEqual(resolved.body.code, 200, '解除成功');
    const paid2 = await request('POST', h.url + `/admin/cashout/${cashoutId}/paid`, { token: admin });
    assert.strictEqual(paid2.body.code, 200, '解除后 paid 放行');
    // 解除重复 → 404（无未解除风险）
    const again = await request('POST', h.url + `/admin/cashout/${cashoutId}/aml_resolve`, { token: admin, body: { note: 'x' } });
    assert.strictEqual(again.body.code, 404, '重复解除 404');
    // 小额出金（不超阈值）→ 无风险标记
    const small = await request('POST', h.url + '/api/user/cashout', { token: member, body: { amount_mx: 50000, clabe: '002180000000000009', clabe_name: 'Juan' } });
    assert.strictEqual(small.body.code, 200);
    const riskSmall = d.prepare('SELECT count(*) c FROM mx_cashout_risk WHERE cashout_id = ?').get(small.body.data.cashout_id).c;
    assert.strictEqual(riskSmall, 0, '小额无风险标记');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
}, { timeout: 45000 });

test('L44 (b) 跨币种：CO 出金（COP minor）阈值按国别配置命中 → 风险标记；申报记录币种=COP', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'l44b-'));
  const h = await startApp({ dbPath: path.join(tmp, 'b.sqlite') });
  const d = seed(h);
  // 夹具会员 9001 转 CO（buildFixtureDb 已建会员；prize_cash 基线已由 seed 重建）
  d.prepare("UPDATE member SET country_code = 'CO', currency_code = 'COP' WHERE id = 9001").run();
  d.prepare("UPDATE mx_kyc SET status='approved', doc_type='CC', full_name='Carlos', id_image_url='seeded-co' WHERE member_id = 9001").run();
  const member = signMember(9001, process.env.JWT_SECRET);
  try {
    // CO 阈值（minor，uif 16000000 分 = COP 160,000）——超阈值出金
    const r = await request('POST', h.url + '/api/user/cashout', { token: member, body: { amount_mx: 17000000, clabe: '3216549870', clabe_name: 'Carlos' } });
    assert.strictEqual(r.body.code, 200, 'CO 大额出金 200: ' + JSON.stringify(r.body).slice(0, 100));
    const risk = d.prepare('SELECT rule FROM mx_cashout_risk WHERE cashout_id = ?').get(r.body.data.cashout_id);
    assert.ok(risk, 'CO 命中风险标记');
    const report = d.prepare('SELECT currency, country FROM mx_uif_report WHERE cashout_id = ?').get(r.body.data.cashout_id);
    assert.strictEqual(report.currency, 'COP', '申报币种 COP');
    assert.strictEqual(report.country, 'CO', '申报国别 CO');
  } finally { await stopApp(h); fs.rmSync(tmp, { recursive: true, force: true }); }
}, { timeout: 45000 });
