// LOOP-K N12 专项行为测试：后台发货台（G-37）——队列/异常标记/作废（仅有面单前的单可作废）
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n12-fix-'));
process.env.MX_DB_PATH = path.join(TMP, 'fix.db');
process.env.JWT_SECRET = 'admin-shipping-fix-secret-16+;';

const { startApp, stopApp, signAdmin, request } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N12-fix 后台发货台：队列读取、异常标记写审计、无面单可作废（补偿退费）、有面单不可作废', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const base = handle.url;
    const admin = signAdmin(1, process.env.JWT_SECRET);
    db.prepare("UPDATE member SET country_code = 'MX' WHERE id = 9001").run();
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6001, 'Premio A', 'NO-N12-A', 10000, 2, 10000)").run();
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6001, 'Premio B', 'NO-N12-B', 10000, 2, 10000)").run();
    const p1 = db.prepare("SELECT id FROM prize_record WHERE order_no = 'NO-N12-A'").get().id;
    const p2 = db.prepare("SELECT id FROM prize_record WHERE order_no = 'NO-N12-B'").get().id;
    const ins = (sid, prize, status, label) => db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, address_id, carrier, label_no, fee, status, recipient_name, recipient_phone, recipient_street, recipient_district, recipient_city, recipient_state, recipient_postcode, parcel_weight_kg, parcel_length_cm, parcel_width_cm, parcel_height_cm, created_at, updated_at, failure_reason) VALUES (?, 9001, ?, 1, 'estafeta', ?, 12000, ?, 'J', '5', 'C', 'D', 'Ci', 'St', '06', 1, 10, 10, 10, datetime('now'), datetime('now'), NULL)").run(sid, prize, label, status);
    ins('S-N12-1', p1, 'creating', NULL_LABEL()); // 无面单（可作废）
    ins('S-N12-2', p2, 'in_transit', 'LBL-N12'); // 已建面单（只能标记异常）
    function NULL_LABEL() { return null }

    // 队列读取
    const q = await request('GET', base + '/admin/shipping/queue?status=all', { token: admin });
    assert.strictEqual(q.body.code, 200, '队列读取 200');
    const ids = (q.body.data.items || []).map((x) => x.shipping_id);
    assert.ok(ids.includes('S-N12-1') && ids.includes('S-N12-2'), '队列含两张单');

    // 异常标记（有面单的运输中单）
    const auditBefore = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    const inc = await request('POST', base + '/admin/shipping/S-N12-2/incident', { token: admin, body: { note: 'Paquete dañado' } });
    assert.strictEqual(inc.body.code, 200, '异常标记 200：' + JSON.stringify(inc.body).slice(0, 100));
    const auditAfter = db.prepare('SELECT count(*) c FROM admin_audit_log').get().c;
    assert.ok(auditAfter > auditBefore, '人工标记写审计日志');
    assert.strictEqual(db.prepare("SELECT incident_flag FROM mx_shipping WHERE shipping_id = 'S-N12-2'").get().incident_flag, 1, 'incident_flag 置位');

    // 作废：有面单 → 拒绝 409
    const cancel1 = await request('POST', base + '/admin/shipping/S-N12-2/cancel', { token: admin, body: { reason: 'x' } });
    assert.strictEqual(cancel1.body.code, 409, '已建面单的不得作废');
    // 作废：无面单 creating → 200 且补偿（退运费+奖品回待处理）
    const balBefore = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    const cancel2 = await request('POST', base + '/admin/shipping/S-N12-1/cancel', { token: admin, body: { reason: 'Solicitud del cliente' } });
    assert.strictEqual(cancel2.body.code, 200, '无面单 creating 可作废：' + JSON.stringify(cancel2.body).slice(0, 100));
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE shipping_id = 'S-N12-1'").get().status, 'failed', '作废后 failed');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(p1).status, 0, '奖品回待处理');
    const balAfter = db.prepare('SELECT balance_mx FROM member WHERE id = 9001').get().balance_mx;
    assert.strictEqual(balAfter - balBefore, 12000, '运费原路退回（shipping_refund）');
    const refund = db.prepare("SELECT count(*) c FROM mx_wallet_ledger WHERE source = 'shipping_refund' AND biz_ref LIKE '%S-N12-1%'").get().c;
    assert.strictEqual(refund, 1, '退款流水恰一行');
    t.diagnostic('队列/异常/作废补偿 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});
