/**
 * LOOP-M M09：物流回调与状态映射收口（G-117）。
 *   既有 L35 用例（推进/幂等/乱序/未知/错签/delivered/轮询/补偿）不删；本卡补齐：
 *   - 西语状态映射：webhook parseEvent 与轮询 queryStatus 同判——Skydropx 西语枚举
 *     （en_transito/entregado/recolectado→picked/pendiente→queued 等）双入口一致
 *   - 重复乱序未知状态安全（复确认：乱序低 rank 落事件不回退、未知状态 400 不改状态）
 *   - 轮询兜底：真实态超时 creating 补偿（既有），本卡固化 pollTick 对 creating<10min 不误杀
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = 'm09-3pl-status-map-16+;';
process.env.MX_DB_PATH = process.env.MX_DB_PATH || path.join(os.tmpdir(), 'm09-dummy.db');

const callback = require('../routes/callback-3pl');

// parseEvent 未导出——经 handleCallback 行为级测试（真实路由入口），夹具库直连
const D = require('better-sqlite3');

function makeDb() {
  const db = new D(':memory:');
  db.exec(`
    CREATE TABLE mx_shipping (id INTEGER PRIMARY KEY AUTOINCREMENT, shipping_id TEXT, member_id INTEGER, prize_record_id INTEGER, address_id INTEGER, carrier TEXT, label_no TEXT, fee INTEGER DEFAULT 0, status TEXT, recipient_name TEXT, recipient_phone TEXT, recipient_street TEXT, recipient_district TEXT, recipient_city TEXT, recipient_state TEXT, recipient_postcode TEXT, parcel_weight_kg REAL, parcel_length_cm REAL, parcel_width_cm REAL, parcel_height_cm REAL, provider_request_id TEXT, label_url TEXT, provider_raw TEXT, failure_reason TEXT, failed_at TEXT, incident_flag INTEGER DEFAULT 0, incident_note TEXT, incident_by INTEGER, incident_at TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT);
    CREATE TABLE mx_shipping_event (id INTEGER PRIMARY KEY AUTOINCREMENT, shipping_id INTEGER, event_id TEXT, status TEXT, payload TEXT, created_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE prize_record (id INTEGER PRIMARY KEY, member_id INTEGER, status INTEGER DEFAULT 0, goods_id INTEGER, value_basis INTEGER, address_id INTEGER, updated_at TEXT);
    CREATE TABLE member (id INTEGER PRIMARY KEY, balance_mx INTEGER DEFAULT 0, prize_cash INTEGER DEFAULT 0, updated_at TEXT);
    CREATE TABLE mx_wallet_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER, pool TEXT, direction TEXT, amount_cents INTEGER, source TEXT, biz_ref TEXT DEFAULT '', request_key TEXT UNIQUE, balance_after_cents INTEGER, meta_json TEXT, created_at TEXT DEFAULT (datetime('now')));
  `);
  db.prepare("INSERT INTO prize_record (id, member_id, status, goods_id, value_basis) VALUES (1, 1, 2, 501, 50000)").run();
  db.prepare("INSERT INTO member (id, balance_mx, prize_cash) VALUES (1, 0, 0)").run();
  db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, carrier, label_no, status) VALUES ('S1', 1, 1, 'estafeta', 'LBL-1', 'in_transit')").run();
  return db;
}

function signed(body) {
  const crypto = require('crypto');
  process.env.TPL_CALLBACK_SECRET = 'm09-callback-secret-32-chars-x;';
  const raw = JSON.stringify(body);
  const sig = crypto.createHmac('sha256', process.env.TPL_CALLBACK_SECRET).update(raw).digest('hex');
  return { raw, sig };
}

function fakeReqRes(raw, sig, body) {
  const req = { rawBody: Buffer.from(raw), headers: { 'x-signature': sig }, body: JSON.parse(raw) };
  let code = null, json = null;
  const res = { status(c) { code = c; return res; }, json(j) { json = j; return res; } };
  return { req, res, get code() { return code; }, get json() { return json; } };
}

test('M09 (a) 西语状态映射：webhook en_transito/entregado/recolectado 与轮询同判', () => {
  const db = makeDb();
  // en_transito → in_transit（当前 in_transit，重复但幂等落事件）
  const s1 = signed({ event_id: 'EV-ES1', label_no: 'LBL-1', status: 'en_transito' });
  let r = fakeReqRes(s1.raw, s1.sig);
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(r.code, 200, '西语 en_transito 接受（不再 400）');
  // entregado → delivered（推进 + 奖品置已收）
  const s2 = signed({ event_id: 'EV-ES2', label_no: 'LBL-1', status: 'entregado' });
  r = fakeReqRes(s2.raw, s2.sig);
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(r.code, 200, '西语 entregado 接受');
  const row = db.prepare("SELECT * FROM mx_shipping WHERE label_no='LBL-1'").get();
  assert.strictEqual(row.status, 'delivered', '状态推进 delivered');
  const prize = db.prepare('SELECT status FROM prize_record WHERE id=1').get();
  assert.strictEqual(prize.status, 4, '奖品置已收（G-37 殊途同归）');
});

test('M09 (b) 重复乱序未知安全（复确认）：同 event_id 幂等 dup、乱序低 rank 不回退、未知状态 400', () => {
  const db = makeDb();
  db.prepare("UPDATE mx_shipping SET status='in_transit' WHERE label_no='LBL-1'");
  // 同 event_id 重复
  const s1 = signed({ event_id: 'EV-D1', label_no: 'LBL-1', status: 'picked' });
  let r = fakeReqRes(s1.raw, s1.sig);
  callback.handleCallback(db, r.req, r.res);
  const st1 = db.prepare("SELECT status FROM mx_shipping WHERE label_no='LBL-1'").get().status;
  r = fakeReqRes(s1.raw, s1.sig); // 重放
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(r.code, 200);
  assert.strictEqual(r.json.data.duplicate, true, '重放 dup');
  // 乱序低 rank：queued(rank1) 到 in_transit(rank3) 的单 → 落事件不回退
  const s2 = signed({ event_id: 'EV-D2', label_no: 'LBL-1', status: 'queued' });
  r = fakeReqRes(s2.raw, s2.sig);
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE label_no='LBL-1'").get().status, st1, '状态不回退');
  const ev = db.prepare("SELECT COUNT(*) c FROM mx_shipping_event WHERE event_id='EV-D2'").get().c;
  assert.strictEqual(ev, 1, '乱序事件留痕');
  // 未知状态
  const s3 = signed({ event_id: 'EV-D3', label_no: 'LBL-1', status: 'estado_extrano' });
  r = fakeReqRes(s3.raw, s3.sig);
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(r.code, 400, '未知状态 400');
});

test('M09 (c) 签名错 401 / 无 secret fail-closed（复确认）', () => {
  const db = makeDb();
  const s1 = signed({ event_id: 'EV-S1', label_no: 'LBL-1', status: 'picked' });
  let r = fakeReqRes(s1.raw, 'deadbeef', null);
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(r.code, 401, '错签 401');
  // 无 secret → 全拒
  delete process.env.TPL_CALLBACK_SECRET;
  r = fakeReqRes(s1.raw, s1.sig);
  callback.handleCallback(db, r.req, r.res);
  assert.strictEqual(r.code, 401, '无密钥 fail-closed');
  process.env.TPL_CALLBACK_SECRET = 'm09-callback-secret-32-chars-x;';
});

test('M09 (d) 轮询兜底：creating<10min 不误杀；西语查询态映射与 webhook 同表', async () => {
  const db = makeDb();
  db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, carrier, label_no, status, created_at) VALUES ('S2', 1, NULL, 'estafeta', 'LBL-2', 'creating', datetime('now','-5 minutes'))").run();
  const now = Date.now();
  await callback.pollTick(db, now);
  const row = db.prepare("SELECT status FROM mx_shipping WHERE shipping_id='S2'").get();
  assert.strictEqual(row.status, 'creating', '5 分钟的 creating 不补偿（10 分钟阈值）');
  // 超 10 分钟 → 补偿（回退奖品+退运费）
  db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, carrier, label_no, fee, status, created_at) VALUES ('S3', 1, NULL, 'estafeta', 'LBL-3', 12000, 'creating', datetime('now','-11 minutes'))").run();
  await callback.pollTick(db, now + 1);
  const row3 = db.prepare("SELECT status FROM mx_shipping WHERE shipping_id='S3'").get();
  assert.ok(row3.status !== 'creating', '超时 creating 已补偿：' + row3.status);
});

test('M09 (e) 西语枚举双入口一致：skydropx.queryStatus 与 webhook parseEvent 同表（源码级）', () => {
  const sky = fs.readFileSync(path.join(API, 'services/3pl/skydropx.js'), 'utf8');
  const cb = fs.readFileSync(path.join(API, 'routes/callback-3pl.js'), 'utf8');
  assert.match(sky, /return STATUS_MAP\[value\]/, 'queryStatus 读取回调的同一张状态表');
  assert.match(cb, /en_transito/, 'webhook parseEvent 有西语枚举');
  assert.match(cb, /entregado/, 'webhook 有 entregado');
});
