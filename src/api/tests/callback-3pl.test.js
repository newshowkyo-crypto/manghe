// LOOP-K N11 专项行为测试：3PL 回调与轮询推进（G-36/G-37）——真实调用 routes/callback-3pl.js 的 handleCallback 与 pollTick
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'n11-fix-'));
process.env.MX_DB_PATH = path.join(TMP, 'fix.db');
process.env.JWT_SECRET = 'callback-3pl-fix-secret-16+;';
process.env.TPL_CALLBACK_SECRET = 'n11-callback-secret-16chars!!';

const { startApp, stopApp } = require('./helpers/retired-routes');

after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 清理 */ } });

test('N11-fix 回调推进：queued→picked→in_transit→delivered 且 delivered 同事务置奖品已收；验签/重复幂等/未知单；轮询补偿 creating 超时', async (t) => {
  const handle = await startApp({ dbPath: path.join(TMP, 'case-1.db') });
  try {
    const db = handle.db;
    const threePL = require('../routes/callback-3pl');
    db.prepare("UPDATE member SET country_code = 'MX' WHERE id = 9001").run();
    db.prepare("INSERT INTO goods (id, name, price) VALUES (5001, 'Premio', 60000)").run();
    db.prepare("INSERT INTO blind_box_goods (id, box_id, goods_name, rate, mx_meta) VALUES (6001, 1, 'Premio', 1000, ?)")
      .run(JSON.stringify({ value_cents: 60000, fulfill_type: 'stock', deliverable_countries: ['MX'] }));
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6001, 'Premio', 'NO-N11', 60000, 2, 60000)").run();
    const prizeId = db.prepare('SELECT id FROM prize_record WHERE member_id = 9001').get().id;
    db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, address_id, carrier, label_no, fee, status, recipient_name, recipient_phone, recipient_street, recipient_district, recipient_city, recipient_state, recipient_postcode, parcel_weight_kg, parcel_length_cm, parcel_width_cm, parcel_height_cm, created_at, updated_at, failure_reason) VALUES ('S-TEST-1', 9001, ?, 1, 'estafeta', 'LBL-1', 0, 'queued', 'Juan', '5512345678', 'Calle 1 Centro', 'Centro', 'CDMX', 'CDMX', '06600', 1, 10, 10, 10, datetime('now'), datetime('now'), NULL)").run(prizeId);

    const post = (body, sig) => {
      let out = null; let status = 0;
      const raw = Buffer.from(JSON.stringify(body));
      const req = { rawBody: raw, body, headers: { 'x-signature': sig || crypto.createHmac('sha256', process.env.TPL_CALLBACK_SECRET).update(raw).digest('hex') } };
      const res = { json: (b) => { out = b; }, status: (s) => { status = s; return res; } };
      threePL.handleCallback(db, req, res);
      return { out, status };
    };
    const ev = (id, st) => ({ event_id: id, label_no: 'LBL-1', status: st });

    // 验签：错签 401
    const bad = post(ev('E0', 'picked'), crypto.randomBytes(32).toString('hex')); // 合法长度但错误签名
    assert.strictEqual(bad.status, 401, '错签名 401');
    // 逐步推进
    post(ev('E1', 'picked'));
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE shipping_id = 'S-TEST-1'").get().status, 'picked', 'queued→picked');
    post(ev('E2', 'in_transit'));
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE shipping_id = 'S-TEST-1'").get().status, 'in_transit', 'picked→in_transit');
    post(ev('E3', 'delivered'));
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE shipping_id = 'S-TEST-1'").get().status, 'delivered', '最终 delivered');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prizeId).status, 4, '回执 delivered 同事务把奖品置「已收」(4)（G-37 两路一致）');
    // 重复幂等
    const dup = post(ev('E3', 'delivered'));
    assert.ok(dup.out && dup.out.data && dup.out.data.duplicate, '重复事件幂等');
    // 未知单
    const unknown = post({ event_id: 'E9', label_no: 'LBL-XXX', status: 'delivered' });
    assert.strictEqual(unknown.status, 404, '未知面单 404 不改数据');
    // 轮询兜底：creating 超 10 分钟 → 补偿
    db.prepare("INSERT INTO prize_record (member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (9001, 1, 6001, 'Premio B', 'NO-N11-2', 10000, 2, 10000)").run();
    const prize2 = db.prepare("SELECT id FROM prize_record WHERE order_no = 'NO-N11-2'").get().id;
    db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, address_id, carrier, label_no, fee, status, failure_reason, recipient_name, recipient_phone, recipient_street, recipient_district, recipient_city, recipient_state, recipient_postcode, parcel_weight_kg, parcel_length_cm, parcel_width_cm, parcel_height_cm, created_at, updated_at) VALUES ('S-TEST-2', 9001, ?, 1, 'estafeta', NULL, 12000, 'creating', NULL, 'J', '5', 'C', 'D', 'Ci', 'St', '06', 1, 10, 10, 10, datetime('now', '-15 minutes'), datetime('now'))").run(prize2);
    threePL.pollTick(db, Date.now());
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE shipping_id = 'S-TEST-2'").get().status, 'failed', '卡在 creating 超 10 分钟的轮询触发补偿 → failed');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id = ?').get(prize2).status, 0, '补偿把奖品回待处理');
    t.diagnostic('回调推进/幂等/验签/轮询补偿 — OK');
  } finally { await stopApp(handle); try { fs.unlinkSync(path.join(TMP, 'case-1.db')); } catch { /* 清理 */ } }
});
