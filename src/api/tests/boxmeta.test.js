// H03：mx_meta 编辑端点（EV 守卫 / Σodds / 非负整数 / 落库合并保留其他键）
const fs = require('fs');
const path = require('path');
process.env.MX_DB_PATH = path.join(__dirname, 'fixtures', 'boxmeta-h03.db');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
try { fs.unlinkSync(process.env.MX_DB_PATH); } catch { /* 首次 */ }

const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { getDB } = require('../lib/db');
const ROUTER = require('../routes/admin-mx');

function call(routePath, method, body, param) {
  const layer = ROUTER.stack.find((l) => l.route && l.route.path === routePath && l.route.methods[method]);
  const handle = layer.route.stack[layer.route.stack.length - 1].handle;
  let out = null;
  handle({ params: param || {}, body, query: {}, headers: {} }, { json: (b) => { out = b; } });
  return out;
}

test('H03：GET boxmeta（解析 mx_meta+EV 快照）', () => {
  const db = new Database(process.env.MX_DB_PATH);
  db.exec(`CREATE TABLE blind_box (id INTEGER PRIMARY KEY, name TEXT, price REAL DEFAULT 0, status INTEGER DEFAULT 1, extra_config TEXT, updated_at TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, goods_name TEXT, goods_level TEXT, status INTEGER DEFAULT 1, mx_meta TEXT, updated_at TEXT)`);
  db.prepare(`INSERT INTO blind_box VALUES (8001,'C',299,1,'{"mx":{"price_cents":29900}}',datetime('now'))`).run();
  db.prepare(`INSERT INTO blind_box_goods VALUES (1,8001,'A','SR',1,'{"odds_bps":5000,"value_cents":29900,"fulfill_type":"digital","cashout_rate_bps":9200,"special":null}',datetime('now'))`).run();
  db.prepare(`INSERT INTO blind_box_goods VALUES (2,8001,'B','SSR',1,'{"odds_bps":5000,"value_cents":30000,"fulfill_type":"stock","cashout_rate_bps":8000}',datetime('now'))`).run();
  db.close();
  const r = call('/boxmeta/:boxId', 'get', null, { boxId: '8001' });
  assert.strictEqual(r.code, 200);
  assert.strictEqual(r.data.price_cents, 29900);
  assert.strictEqual(r.data.items.length, 2);
  assert.strictEqual(r.data.ev.ok, true, 'EV=29950≥29900');
  assert.strictEqual(r.data.items[0].mx.cashout_rate_bps, 9200);
});

test('H03：保存合法→落库（保留其他 mx 键）；Σ破坏/EV 破坏/负值 422', () => {
  // 合法保存必须全品提交（守卫按整盒 Σ=10000 校验——单品提交会被正确拒绝）
  call('/boxmeta/:boxId', 'post', { price_cents: 29900, items: [
    { bg_id: 1, odds_bps: 5000, value_cents: 30000, cashout_rate_bps: 9300, fulfill_type: 'stock' },
    { bg_id: 2, odds_bps: 5000, value_cents: 30000 },
  ] }, { boxId: '8001' });
  const db = getDB();
  const mx = JSON.parse(db.prepare('SELECT mx_meta FROM blind_box_goods WHERE id=1').get().mx_meta);
  assert.strictEqual(mx.value_cents, 30000);
  assert.strictEqual(mx.cashout_rate_bps, 9300);
  assert.strictEqual(mx.fulfill_type, 'stock', 'fulfill 更新');
  assert.strictEqual(mx.odds_bps, 5000, '未传键保留');
  const cfg = JSON.parse(db.prepare('SELECT extra_config FROM blind_box WHERE id=8001').get().extra_config);
  assert.strictEqual(cfg.mx.price_cents, 29900, 'price 落 extra_config.mx');
  // Σ 破坏
  let r = call('/boxmeta/:boxId', 'post', { price_cents: 29900, items: [{ bg_id: 1, odds_bps: 4000, value_cents: 30000 }] }, { boxId: '8001' });
  assert.strictEqual(r.code, 422);
  assert.ok(/ERR_EV_INVALID/.test(r.msg), 'Σ=9000≠10000 拒');
  // EV 破坏
  r = call('/boxmeta/:boxId', 'post', { price_cents: 50000, items: [{ bg_id: 1, odds_bps: 5000, value_cents: 30000 }, { bg_id: 2, odds_bps: 5000, value_cents: 30000 }] }, { boxId: '8001' });
  assert.strictEqual(r.code, 422, 'EV 30000 < 50000 拒');
  // 负值
  r = call('/boxmeta/:boxId', 'post', { price_cents: 29900, items: [{ bg_id: 1, odds_bps: 5000, value_cents: -1 }] }, { boxId: '8001' });
  assert.strictEqual(r.code, 422, '负 value 拒');
});
