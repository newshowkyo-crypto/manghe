// N54：import-msrp-sources 核心函数测试（内存库最小表 + 夹具槽位）。
const { test } = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');

const { importSources, isValidSource, toCents } = require('../scripts/import-msrp-sources');

function memDb() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE goods (id INTEGER PRIMARY KEY, name TEXT, msrp_mx INTEGER, msrp_source TEXT)`);
  db.exec(`CREATE TABLE blind_box_goods (id INTEGER PRIMARY KEY, box_id INTEGER, status INTEGER DEFAULT 1, mx_meta TEXT)`);
  db.exec(`CREATE TABLE admin_audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, admin_username TEXT, action TEXT, resource TEXT, resource_id TEXT, details TEXT, ip TEXT, user_agent TEXT, created_at TEXT DEFAULT (datetime('now')))`);
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (1001, 'Tarjeta A', 10000)").run();
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (1002, 'Tarjeta B', 20000)").run();
  // 在售槽位引用 1001
  db.prepare("INSERT INTO blind_box_goods (id, box_id, status, mx_meta) VALUES (11, 8001, 1, JSON_OBJECT('goods_id', 1001, 'value_cents', 10000, 'odds_bps', 500))").run();
  return db;
}

test('N54 导入：合法链接与 nominal → 两列与槽位面值同步更新、审计新增', () => {
  const db = memDb();
  const csv = 'goods_id,nombre,msrp_mxn,fuente\n1001,Tarjeta A,150.50,https://example.com/a\nTarjeta B,190,nominal\n';
  const s = importSources(db, csv, {});
  assert.strictEqual(s.matched, 2, '匹配 2');
  assert.strictEqual(s.invalid, 0); assert.strictEqual(s.unmatched, 0);
  const g = db.prepare('SELECT id, msrp_mx, msrp_source FROM goods ORDER BY id').all();
  assert.deepStrictEqual(g.map((r) => [r.msrp_mx, r.msrp_source]), [[15050, 'https://example.com/a'], [19000, 'nominal']]);
  const slot = db.prepare("SELECT json_extract(mx_meta,'$.value_cents') v FROM blind_box_goods WHERE id = 11").get();
  assert.strictEqual(slot.v, 15050, '槽位面值同步为同一估值');
  assert.ok(db.prepare("SELECT id FROM admin_audit_log WHERE action = 'msrp_import' AND admin_username = 'import-msrp-sources'").get(), '审计新增');
  console.log('  两列更新+槽位同步+审计 OK');
});

test('N54 导入：非法来源 / 估值非正 / 未知 id / 重名 → 计数且不写入', () => {
  const db = memDb();
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (1003, 'Dup', 5000)").run();
  db.prepare("INSERT INTO goods (id, name, msrp_mx) VALUES (1004, 'Dup', 6000)").run();
  const csv = [
    'goods_id,msrp_mxn,fuente',
    '1001,100,javascript:alert(1)',   // 来源非法
    '1001,0,https://example.com/x',   // 估值 0
    '1001,-5,https://example.com/y',  // 负数
    '9999,100,https://example.com/z', // 未知 id
    'Dup,100,https://example.com/w',  // 重名
  ].join('\n');
  const s = importSources(db, csv, {});
  assert.strictEqual(s.invalid, 3, '校验失败 3');
  assert.strictEqual(s.unmatched, 2, '未匹配 2（未知 id + 重名）');
  assert.strictEqual(s.matched, 0);
  const g = db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id = 1001').get();
  assert.strictEqual(g.msrp_mx, 10000); assert.strictEqual(g.msrp_source, null, '未写入');
  console.log('  invalid=3 unmatched=2 无写入');
});

test('N54 导入：--dry-run 计数正确且库不变', () => {
  const db = memDb();
  const csv = 'goods_id,msrp_mxn,fuente\n1001,150.50,https://example.com/a\n';
  const before = db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id = 1001').get();
  const s = importSources(db, csv, { dryRun: true });
  assert.strictEqual(s.matched, 1); assert.strictEqual(s.dry_run, true);
  const after = db.prepare('SELECT msrp_mx, msrp_source FROM goods WHERE id = 1001').get();
  assert.deepStrictEqual(after, before, '库不变');
  assert.strictEqual(db.prepare('SELECT count(*) c FROM admin_audit_log').get().c, 0);
  console.log('  dry-run 计数对、库不变、无审计');
});

test('N54 导入：坏行跳过其余照常写入（事务按行粒度）', () => {
  const db = memDb();
  const csv = 'goods_id,msrp_mxn,fuente\n1002,250,https://example.com/b\n1001,bad,https://example.com/a\n';
  const s = importSources(db, csv, {});
  assert.strictEqual(s.matched, 1); assert.strictEqual(s.invalid, 1, '坏行计 1');
  assert.strictEqual(db.prepare('SELECT msrp_mx FROM goods WHERE id = 1002').get().msrp_mx, 25000, '好行已写入');
  console.log('  坏行跳过、好行写入');
});

test('N54 来源与估值判定：URL 形式、nominal、toCents', () => {
  assert.strictEqual(isValidSource('https://example.com/a'), true);
  assert.strictEqual(isValidSource('http://example.com/a'), true);
  assert.strictEqual(isValidSource('nominal'), true);
  assert.strictEqual(isValidSource('javascript:alert(1)'), false);
  assert.strictEqual(isValidSource('/relative/path'), false);
  assert.strictEqual(isValidSource(''), false);
  assert.strictEqual(toCents('150.50'), 15050);
  assert.strictEqual(toCents('$1,250'), 125000);
  assert.strictEqual(toCents('0'), null);
  assert.strictEqual(toCents('-3'), null);
  assert.strictEqual(toCents('abc'), null);
  console.log('  来源/估值判定 OK');
});
