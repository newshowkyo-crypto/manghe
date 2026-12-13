// LOOP-L L35：物流回调与轮询——行为测试（真实 handleCallback/pollTick 函数 ↔ 临时库）。
// 卡面：(1) 事件乱序、重复、未知状态均安全处理；(2) mock：webhook 错签、网络超时、状态回退；
// (3) 系统：fake provider 推送到用户轨迹（delivered 处理 + 轮询兜底）。
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Database = require('better-sqlite3');

const API = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'l35-poll-test-secret-16';
process.env.MX_DB_PATH = path.join(require('node:os').tmpdir(), 'shipping-callback-polling-' + process.pid + '.db');
const cb3pl = require('../routes/callback-3pl');

const SECRET = 'l35-callback-secret-32b-ok!';
process.env.TPL_CALLBACK_SECRET = SECRET;

function makeDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'l35-'));
  const db = new Database(path.join(dir, 's.sqlite'));
  db.exec(fs.readFileSync(path.join(API, '..', '..', 'database', 'schema.sql'), 'utf8'));
  require('../lib/migrate').runAllMigrations(db, { appliedBy: 't' });
  db.prepare("INSERT INTO member (id, mobile, password, status) VALUES (9001, '18800009999', 'x', 1)").run();
  db.prepare("INSERT INTO prize_record (id, member_id, box_id, goods_id, goods_name, order_no, prize_value, status, value_basis) VALUES (1, 9001, 8001, 6001, 'Premio L35', 'NO-L35', 10000, 2, 10000)").run();
  db.prepare("INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, carrier, label_no, fee, status, recipient_name) VALUES ('L35-S1', 9001, 1, 'skydropx', 'SK-L35-1', 0, 'queued', 'A')").run();
  return { db, cleanup: () => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

/** 构造签名回调请求 + 可断言 res（statusCode/body 都挂在 res 上） */
function event(bodyObj, sigOverride) {
  const raw = JSON.stringify(bodyObj);
  const res = { statusCode: 0, body: null, status(c) { res.statusCode = c; return res; }, json(b) { res.body = b; return res; } };
  const sig = sigOverride || crypto.createHmac('sha256', process.env.TPL_CALLBACK_SECRET).update(raw).digest('hex');
  const req = { rawBody: Buffer.from(raw), body: bodyObj, headers: { 'x-signature': sig } };
  return { req, res };
}

test('L35 (a) 合法事件推进 queued→in_transit；事件幂等（同 event_id 重复 → duplicate 不重复迁移）；乱序（低 rank 回退）安全落事件不改状态', () => {
  const { db, cleanup } = makeDb();
  try {
    // queued → in_transit
    let { req, res } = event({ event_id: 'E1', label_no: 'SK-L35-1', status: 'in_transit' });
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(db.prepare('SELECT status FROM mx_shipping WHERE label_no=?').get('SK-L35-1').status, 'in_transit');
    // 重复 E1 → duplicate
    ({ req, res } = event({ event_id: 'E1', label_no: 'SK-L35-1', status: 'in_transit' }));
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(res.body.data.duplicate, true, '重复事件幂等');
    // 乱序：picked（rank 2 < 3）→ 事件落库但状态不变
    ({ req, res } = event({ event_id: 'E2', label_no: 'SK-L35-1', status: 'picked' }));
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(db.prepare('SELECT status FROM mx_shipping WHERE label_no=?').get('SK-L35-1').status, 'in_transit', '乱序不回退');
    assert.strictEqual(db.prepare('SELECT count(*) c FROM mx_shipping_event WHERE shipping_id=1').get().c, 2, '乱序事件保留（provider event id 游标）');
    // 未知 label → 404；未知状态 → 400
    ({ req, res } = event({ event_id: 'E3', label_no: 'NO-SUCH', status: 'in_transit' }));
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(res.statusCode, 404);
    ({ req, res } = event({ event_id: 'E4', label_no: 'SK-L35-1', status: 'teleported' }));
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(res.statusCode, 400, '未知状态 400');
  } finally { cleanup(); }
});

test('L35 (b) mock：webhook 错签 → 401 且不改状态；delivered → 状态 delivered + prize status=3（已收）', () => {
  const { db, cleanup } = makeDb();
  try {
    // 错签（长度不等的坏签名——verify 长度守卫应 401 而非 RangeError 500）
    let { req, res } = event({ event_id: 'E0', label_no: 'SK-L35-1', status: 'delivered' }, 'bad');
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(res.statusCode, 401, '错签 401');
    assert.strictEqual(db.prepare('SELECT status FROM mx_shipping WHERE label_no=?').get('SK-L35-1').status, 'queued', '错签不改状态');
    // 先推进到 in_transit 再 delivered
    ({ req, res } = event({ event_id: 'E5', label_no: 'SK-L35-1', status: 'in_transit' }));
    cb3pl.handleCallback(db, req, res);
    ({ req, res } = event({ event_id: 'E6', label_no: 'SK-L35-1', status: 'delivered' }));
    cb3pl.handleCallback(db, req, res);
    assert.strictEqual(db.prepare('SELECT status FROM mx_shipping WHERE label_no=?').get('SK-L35-1').status, 'delivered');
    assert.strictEqual(db.prepare('SELECT status FROM prize_record WHERE id=1').get().status, 4, 'delivered → 奖品已收（status=4，receipt 语义）');
  } finally { cleanup(); }
});

test('L35 (c) 轮询兜底：creating 超 10 分钟 → compensation（status=failed + 运费退回 balance）；mock 态轮询跳过推进', async () => {
  const { db, cleanup } = makeDb();
  try {
    // 超时 creating
    db.prepare(`INSERT INTO mx_shipping (shipping_id, member_id, prize_record_id, carrier, label_no, fee, status, recipient_name, created_at) VALUES ('L35-T1', 9001, 2, 'skydropx', NULL, 12000, 'creating', 'B', datetime('now', '-15 minutes'))`).run();
    const before = db.prepare('SELECT balance_mx FROM member WHERE id=9001').get().balance_mx;
    await cb3pl.pollTick(db);
    assert.strictEqual(db.prepare("SELECT status FROM mx_shipping WHERE shipping_id='L35-T1'").get().status, 'failed', 'creating 超时 → compensation failed');
    const after = db.prepare('SELECT balance_mx FROM member WHERE id=9001').get().balance_mx;
    assert.strictEqual(after - before, 12000, '运费退回（shipping_refund → balance 池）');
    // mock 态（TPL_MODE 缺省 mock）：queued/in_transit 单不推进（由 trackView 查询推进）
    await cb3pl.pollTick(db);
    assert.strictEqual(db.prepare('SELECT status FROM mx_shipping WHERE label_no=?').get('SK-L35-1').status, 'queued', 'mock 态轮询不改变状态（仍 queued）');
  } finally { cleanup(); }
}, { timeout: 30000 });
